import {inside,stopLines} from './catalog.js';
import {regionalEstimates,retainRegionalEta,smoothRegionalEta,regionalVehicleDestination,regionalDirectionId,REGIONAL_POLL_MS} from './regional-eta.js';

// Use the actual WebView identity with an explicit application product token.
export function regionalHeaders(userAgent){
 const ua=typeof userAgent==='string'?userAgent.trim():'';
 const identity='BusqueSeuOnibus/1.0 (+https://busqueseuonibus.com)';
 return {Accept:'application/json','User-Agent':ua&&ua.length<=512&&!/[\r\n\x00]/.test(ua)?ua+' '+identity:identity};
}

// CCM snapshot time is not vehicle GPS time. Preserve source age and never invent ETA.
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
 const vehicles=[],seen=new Set();
 for(const v of matches[0].onibus){
  if(!v||typeof v.prefixo!=='string'||!v.prefixo.trim()||!['ida','volta','circular'].includes(v.sentido)||!Number.isFinite(v.lat)||!Number.isFinite(v.lng)||Math.abs(v.lat)>90||Math.abs(v.lng)>180||!Number.isFinite(v.idade_s)||v.idade_s<0)continue;
  const captured=stamp-v.idade_s*1000;
  if(!Number.isFinite(captured)||captured<0||now-captured>(available?300000:900000))continue;
  const item={source:'ARTESP',prefix:v.prefixo,line:code,direction:v.sentido,destination:({ida:'Ida',volta:'Volta',circular:'Circular'})[v.sentido],lat:v.lat,lon:v.lng,capturedAt:new Date(captured).toISOString(),...(!available?{lastKnown:true}:{})};
  const key=item.prefix+':'+item.direction;
  if((!p.prefix||String(p.prefix)===item.prefix)&&inside(item,p)&&!seen.has(key)){seen.add(key);vehicles.push(item);}
 }
 return {status:available?'ONLINE':'DEGRADED',reference:new Date(stamp).toISOString(),vehicles};
}

// No default network endpoint: deploy only with an authorized source matching this contract.
export function makeRegionalLive(http,getEndpoint,loadCatalog,now=()=>Date.now(),options={}){
 const headers=regionalHeaders(options.userAgent);
 const cache=new Map(),pending=new Map(),history=new Map(),etaCache=new Map();let cooldown=0,cooldownReason='RATE_LIMIT';const denied=new Map();
 async function api(p={}){
  const empty=(status,reason)=>({status,vehicles:[],...(reason?{reason}:{})});
  try{
   const raw=await getEndpoint();if(!raw)return empty('SCHEDULE_ONLY');
   const endpoint=new URL(raw);if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)return empty('UNAVAILABLE','INVALID_ENDPOINT');
   const catalog=await loadCatalog(),line=catalog.lines[p.lineId];
   if(line?.source!=='ARTESP'||typeof line.code!=='string'||!/^\d{1,5}[A-Z0-9]*$/i.test(line.code))return empty('SCHEDULE_ONLY','CATALOG_CODE');
   const code=line.code,key=endpoint.href+'|'+code,old=cache.get(key);
   if(denied.has(endpoint.href))return empty('UNAVAILABLE',denied.get(endpoint.href));
   let root;
   const ttl=REGIONAL_POLL_MS;
   if(old&&now()-old.at<ttl)root=old.root;
   else{
    if(now()<cooldown)return empty('UNAVAILABLE',cooldownReason);
    if(!pending.has(key)){
     const url=new URL(endpoint.href);url.searchParams.set('linhas',code);
     const work=(async()=>{
      let r;
      try{r=await http.request({url:url.href,method:'GET',headers,connectTimeout:12000,readTimeout:15000});}catch{throw Error('NETWORK');}
      if([401,403].includes(r.status))denied.set(endpoint.href,'HTTP_'+r.status);
      if(r.status===429){cooldown=now()+300000;cooldownReason='HTTP_429';}
      if(r.status!==200)throw Error(Number.isInteger(r.status)?'HTTP_'+r.status:'NETWORK');
      let data;try{data=typeof r.data==='string'?JSON.parse(r.data):r.data;}catch{throw Error('INVALID_FORMAT');}
      const normalized=normalizeRegionalPositions(data,code,{},now());
      if(!['ONLINE','DEGRADED'].includes(normalized.status))throw Error(normalized.reason||'INVALID_FORMAT');
      if(normalized.status==='ONLINE'){
       const h=history.get(key)||{latest:new Map(),previous:new Map()};
       for(const v of normalized.vehicles){const k=v.prefix+':'+v.direction,old=h.latest.get(k);if(!old||Date.parse(v.capturedAt)-Date.parse(old.capturedAt)>=10000){if(old)h.previous.set(k,old);h.latest.set(k,v);}}
       for(const [k,v] of h.latest)if(now()-Date.parse(v.capturedAt)>180000){h.latest.delete(k);h.previous.delete(k);}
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
   return {...data,vehicles:data.vehicles.map(v=>({...v,destination:regionalVehicleDestination(catalog,p.lineId,v)}))};
  }catch(e){const reason=e?.message||'';return empty('UNAVAILABLE',/^(HTTP_\d{3}|NETWORK|INVALID_FORMAT|CLOCK_SKEW|LINE_NOT_FOUND|LINE_UNAVAILABLE)$/.test(reason)?reason:'INTERNAL');}
 }
 async function arrivals(stopId,lineId,{allLines=false}={}){
  const c=await loadCatalog();
  if(!c.stops[stopId])return {source:'ARTESP',status:'NO_PREDICTION',arrivals:[]};
  const ids=[...new Set([...(c.byStop[stopId]||[]).map(([tid])=>c.trips[tid]?.[0]),...(c.routeOnlyStops?.[stopId]||[]).map(p=>p.lineId)])].filter(id=>c.lines[id]?.source==='ARTESP');
  const selected=lineId&&ids.includes(lineId)?[lineId]:ids;
  const scheduled=stopLines(c,stopId,new Date(now())).filter(l=>selected.includes(l.id)&&Number.isFinite(Date.parse(l.nextScheduled))).map(l=>({source:'ARTESP',scheduled:true,code:l.code,destination:l.destination,direction:l.direction,etaAt:l.nextScheduled}));
  // Nearby cards show published schedules without opening many live requests.
  // A selected stop can query up to four distinct routes; the same API cache
  // and in-flight requests are shared by the map and the stop details.
  const liveIds=lineId&&ids.includes(lineId)?[lineId]:allLines?selected.slice(0,4):[];
  const rows=(await Promise.all(liveIds.map(async id=>{
   let endpoint;try{endpoint=new URL(await getEndpoint());}catch{return [];}
   const line=c.lines[id],key=JSON.stringify([endpoint.href,stopId,id]);
   let data={status:'UNAVAILABLE',vehicles:[]},fresh=[];
   try{
    data=await api({lineId:id});
    if(data.status==='ONLINE')fresh=regionalEstimates(c,stopId,id,data.vehicles,history.get(endpoint.href+'|'+line.code)?.previous||new Map(),now());
   }catch{}
   const previous=etaCache.get(key)||[],stamp=now();
   const vehicleKey=v=>JSON.stringify([v.prefix,v.direction]);
   const previousByVehicle=new Map(previous.map(v=>[vehicleKey(v),v]));
   fresh=fresh.map(v=>smoothRegionalEta(v,previousByVehicle.get(vehicleKey(v)),stamp));
   const freshKeys=new Set(fresh.map(vehicleKey));
   const held=previous.filter(v=>!freshKeys.has(vehicleKey(v))).map(v=>retainRegionalEta(c,v,data.status==='ONLINE'?data.vehicles:[],stamp)).filter(Boolean);
   const result=[...fresh,...held].filter(v=>Date.parse(v.etaAt)>=stamp);
   etaCache.delete(key);if(result.length)etaCache.set(key,result);
   while(etaCache.size>128)etaCache.delete(etaCache.keys().next().value);
   return result;
  }))).flat();
  // Do not duplicate the same line with a timetable estimate if a live
  // estimate already exists. Do not label timetable predictions as live.
  const directionKey=v=>JSON.stringify([v.code,v.gtfsDirection??regionalDirectionId(v.direction),String(v.destination||'').trim()]);
  const liveDirections=new Set(rows.map(directionKey));
  const combined=[...rows,...scheduled.filter(v=>!liveDirections.has(directionKey(v))&&Date.parse(v.etaAt)>=now())].sort((a,b)=>Date.parse(a.etaAt)-Date.parse(b.etaAt));
  return {source:'ARTESP',status:rows.length?'ONLINE':combined.length?'SCHEDULE_ONLY':'NO_PREDICTION',arrivals:combined};
 }
 return {api,arrivals};
}
