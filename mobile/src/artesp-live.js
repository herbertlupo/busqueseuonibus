import {deduplicateFleet,canonicalPrefix} from './vehicle-identity.js';
import {boundedMap,vehicleMotion,confirmedDeviation,limitedRequester} from './transit-enhancements.js';
import {makeEmtuPrimary} from './emtu-live.js';
import {inside,stopLines} from './catalog.js';
import {regionalEstimates,retainRegionalEta,smoothRegionalEta,regionalVehicleDestination,regionalDirectionId,REGIONAL_POLL_MS} from './regional-eta.js';

export function regionalHeaders(userAgent){
 const ua=typeof userAgent==='string'?userAgent.trim():'';
 const identity='BusqueSeuOnibus/1.0 (+https://busqueseuonibus.com)';
 return {Accept:'application/json','User-Agent':ua&&ua.length<=512&&!/[\r\n\x00]/.test(ua)?ua+' '+identity:identity};
}

export function normalizeRegionalPositions(root,code,p={},now=Date.now()){
 const empty=(status,reason)=>({status,vehicles:[],...(reason?{reason}:{})});
 const stamp=typeof root?.atualizado_em==='string'&&/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(root.atualizado_em)?Date.parse(root.atualizado_em):NaN;
 if(!Number.isFinite(stamp)||!Array.isArray(root?.linhas))return empty('UNAVAILABLE','INVALID_FORMAT');
 if(stamp>now+15000)return empty('UNAVAILABLE','CLOCK_SKEW');
 const matches=root.linhas.filter(l=>l?.codigo===code);
 if(matches.length!==1)return empty('UNAVAILABLE','LINE_NOT_FOUND');
 if(typeof matches[0].disponivel!=='boolean')return empty('UNAVAILABLE','INVALID_FORMAT');
 const available=matches[0].disponivel;
 if(!Array.isArray(matches[0].onibus))return empty('UNAVAILABLE','INVALID_FORMAT');
 const vehicles=[];
 for(const v of matches[0].onibus){
  if(!v||typeof v.prefixo!=='string'||!v.prefixo.trim()||!['ida','volta','circular'].includes(v.sentido)||!Number.isFinite(v.lat)||!Number.isFinite(v.lng)||Math.abs(v.lat)>90||Math.abs(v.lng)>180||!Number.isFinite(v.idade_s)||v.idade_s<0)continue;
  const captured=stamp-v.idade_s*1000;
  if(!Number.isFinite(captured)||captured<0||now-captured>(available?300000:900000))continue;
  const item={source:'ARTESP',...(root.provider==='EMTU_NOXXONSAT'?{provider:root.provider}:{}),prefix:canonicalPrefix(v.prefixo),line:code,direction:v.sentido,destination:({ida:'Ida',volta:'Volta',circular:'Circular'})[v.sentido],lat:v.lat,lon:v.lng,capturedAt:new Date(captured).toISOString(),...(typeof v.accessible==='boolean'?{accessible:v.accessible}:{}),...(typeof v.insideRoute==='boolean'?{insideRoute:v.insideRoute}:{}),...(Number.isSafeInteger(v.routeId)?{routeId:v.routeId}:{}),...(!available?{lastKnown:true}:{})};
  if((!p.prefix||canonicalPrefix(p.prefix)===item.prefix)&&inside(item,p))vehicles.push(item);
 }
 return {status:available?'ONLINE':'DEGRADED',reference:new Date(stamp).toISOString(),vehicles:deduplicateFleet(vehicles)};
}

export function makeRegionalLive(http,getEndpoint,loadCatalog,now=()=>Date.now(),options={}){
 const headers=regionalHeaders(options.userAgent),transport=limitedRequester(http,3);
 const emtu=options.emtuPrimary?makeEmtuPrimary(transport,now,headers):null;
 const cache=new Map(),pending=new Map(),history=new Map(),etaCache=new Map();let cooldown=0,cooldownReason='RATE_LIMIT';const denied=new Map();
 async function api(p={}){
  const empty=(status,reason)=>({status,vehicles:[],...(reason?{reason}:{})});
  try{
   const raw=await getEndpoint();if(!raw)return empty('SCHEDULE_ONLY');
   const endpoint=new URL(raw);if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)return empty('UNAVAILABLE','INVALID_ENDPOINT');
   const catalog=await loadCatalog(),line=catalog.lines[p.lineId];
   if(line?.source!=='ARTESP'||typeof line.code!=='string'||!/^\d{1,5}[A-Z0-9]*$/i.test(line.code.trim()))return empty('SCHEDULE_ONLY','CATALOG_CODE');
   const code=line.code.trim(),key=endpoint.href+'|'+code,old=cache.get(key);
   if(!emtu&&denied.has(endpoint.href))return empty('UNAVAILABLE',denied.get(endpoint.href));
   let root;
   const ttl=REGIONAL_POLL_MS;
   if(old&&now()-old.at<ttl)root=old.root;
   else{
    if(!emtu&&now()<cooldown)return empty('UNAVAILABLE',cooldownReason);
    if(!pending.has(key)){
     const url=new URL(endpoint.href);url.searchParams.set('linhas',code);
     const work=(async()=>{
      // Do not resolve ambiguous regional line codes against the other provider.
      const unique=emtu&&Object.values(catalog.lines).filter(l=>l?.source==='ARTESP'&&String(l.code).trim()===code).length===1;
      let data=unique?await emtu(code):null;
      if(!data){
      if(denied.has(endpoint.href))throw Error(denied.get(endpoint.href));
      if(now()<cooldown)throw Error(cooldownReason);
      let r;
      try{r=await transport.request({url:url.href,method:'GET',headers,connectTimeout:12000,readTimeout:15000});}catch{throw Error('NETWORK');}
      if([401,403].includes(r.status))denied.set(endpoint.href,'HTTP_'+r.status);
      if(r.status===429){cooldown=now()+300000;cooldownReason='HTTP_429';}
      if(r.status!==200)throw Error(Number.isInteger(r.status)?'HTTP_'+r.status:'NETWORK');
      try{data=typeof r.data==='string'?JSON.parse(r.data):r.data;}catch{throw Error('INVALID_FORMAT');}
      }
      const normalized=normalizeRegionalPositions(data,code,{},now());
      if(!['ONLINE','DEGRADED'].includes(normalized.status))throw Error(normalized.reason||'INVALID_FORMAT');
      if(normalized.status==='ONLINE'){
       const provider=data.provider==='EMTU_NOXXONSAT'?'EMTU_NOXXONSAT':'CCM';
       const prior=history.get(key);
       if(prior&&prior.provider!==provider){for(const cacheKey of etaCache.keys()){const parts=JSON.parse(cacheKey);if(parts[0]===endpoint.href&&catalog.lines[parts[2]]?.code?.trim()===code)etaCache.delete(cacheKey);}}
       const h=prior?.provider===provider?prior:{provider,latest:new Map(),previous:new Map(),older:new Map()};
       for(const v of normalized.vehicles){const k=v.prefix+':'+v.direction,old=h.latest.get(k);if(!old||Date.parse(v.capturedAt)-Date.parse(old.capturedAt)>=10000){if(old){const older=h.previous.get(k);if(older)h.older.set(k,older);h.previous.set(k,old);}h.latest.set(k,v);}}
       for(const [k,v] of h.latest)if(now()-Date.parse(v.capturedAt)>180000){h.latest.delete(k);h.previous.delete(k);h.older.delete(k);}
       history.set(key,h);if(history.size>16)history.delete(history.keys().next().value);
      }
      cache.set(key,{root:data,at:now()});if(cache.size>32)cache.delete(cache.keys().next().value);return data;
     })();
     pending.set(key,work);
     work.then(()=>pending.delete(key),()=>pending.delete(key));
    }
    root=await pending.get(key);
   }
   const data=normalizeRegionalPositions(root,code,p,now());
   return {...data,vehicles:data.vehicles.map(v=>({...v,destination:regionalVehicleDestination(catalog,p.lineId,v),...vehicleMotion(history.get(key)?.previous.get(v.prefix+':'+v.direction),v,now()),...(confirmedDeviation(history.get(key)?.previous.get(v.prefix+':'+v.direction),v,now())?{possibleDeviation:true}:{})}))};
  }catch(e){const reason=e?.message||'';return empty('UNAVAILABLE',/^(HTTP_\d{3}|NETWORK|INVALID_FORMAT|CLOCK_SKEW|LINE_NOT_FOUND|LINE_UNAVAILABLE)$/.test(reason)?reason:'INTERNAL');}
 }
 async function arrivals(stopId,lineId,{allLines=false}={}){
  const c=await loadCatalog();
  if(!c.stops[stopId])return {source:'ARTESP',status:'NO_PREDICTION',arrivals:[]};
  const ids=[...new Set([...(c.byStop[stopId]||[]).map(([tid])=>c.trips[tid]?.[0]),...(c.routeOnlyStops?.[stopId]||[]).map(p=>p.lineId)])].filter(id=>c.lines[id]?.source==='ARTESP');
  const selected=lineId&&ids.includes(lineId)?[lineId]:ids;
  const scheduled=stopLines(c,stopId,new Date(now())).filter(l=>selected.includes(l.id)&&Number.isFinite(Date.parse(l.nextScheduled))).map(l=>({source:'ARTESP',catalogLineId:l.id,scheduled:true,code:l.code,destination:l.destination,direction:l.direction,etaAt:l.nextScheduled}));
  const liveIds=lineId&&ids.includes(lineId)?[lineId]:allLines?selected:[];
  const rows=(await boundedMap(liveIds,3,async id=>{
   let endpoint;try{endpoint=new URL(await getEndpoint());}catch{return [];}
   const line=c.lines[id],key=JSON.stringify([endpoint.href,stopId,id]);
   let data={status:'UNAVAILABLE',vehicles:[]},fresh=[];
   try{
    data=await api({lineId:id});
    if(data.status==='ONLINE')fresh=regionalEstimates(c,stopId,id,data.vehicles,history.get(endpoint.href+'|'+line.code.trim())?.previous||new Map(),now(),history.get(endpoint.href+'|'+line.code.trim())?.older);
   }catch{}
   const previous=etaCache.get(key)||[],stamp=now();
   const vehicleKey=v=>JSON.stringify([v.prefix,v.direction]);
   const previousByVehicle=new Map(previous.map(v=>[vehicleKey(v),v]));
   fresh=fresh.map(v=>smoothRegionalEta(v,previousByVehicle.get(vehicleKey(v)),stamp));
   const freshKeys=new Set(fresh.map(vehicleKey));
   const held=previous.filter(v=>!freshKeys.has(vehicleKey(v))).map(v=>retainRegionalEta(c,v,data.status==='ONLINE'?data.vehicles:[],stamp)).filter(Boolean);
   const result=[...fresh,...held].filter(v=>Date.parse(v.etaAt)>=stamp).map(v=>({...v,catalogLineId:id}));
   etaCache.delete(key);if(result.length)etaCache.set(key,result);
   while(etaCache.size>128)etaCache.delete(etaCache.keys().next().value);
   return result;
  })).flat();
  const directionKey=v=>JSON.stringify([v.code,v.gtfsDirection??regionalDirectionId(v.direction),String(v.destination||'').trim()]);
  const liveDirections=new Set(rows.map(directionKey));
  const combined=[...rows,...scheduled.filter(v=>!liveDirections.has(directionKey(v))&&Date.parse(v.etaAt)>=now())].sort((a,b)=>Date.parse(a.etaAt)-Date.parse(b.etaAt));
  return {source:'ARTESP',status:rows.length?'ONLINE':combined.length?'SCHEDULE_ONLY':'NO_PREDICTION',arrivals:combined};
 }
 return {api,arrivals};
}
