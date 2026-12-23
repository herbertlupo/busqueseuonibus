import {deduplicateFleet,confirmedSptransPrefix} from './vehicle-identity.js';
import {vehicleMotion,boundedMap} from './transit-enhancements.js';
import {lineKey,authBlocked,blockedResponse,freshRaw,officialLineGroups,predictionGroup,stopPredictionGroups,rawVehicles} from './sptrans-fleet-fallback.js';
import {distance,inside} from './catalog.js';
import {fleetHistory,officialRows,gpsArrivals,rowKey,freshOfficialArrival,upsertSptransArrival,officialServices,arrivalServiceKey,chooseSptransArrivals} from './sptrans-arrivals.js';
import {createTransport,ttlFor,referenceAge,failure,httpReason} from './live-resilience.js';
const BASE='https://api.olhovivo.sptrans.com.br/v2.1';
const status=e=>['TOKEN_MISSING','AUTH_FAILED'].includes(e.message)?e.message:'UNAVAILABLE';
export function makeLive(http,getToken,loadCatalog,now=()=>Date.now(),options={}){
 let authenticated=false,sessionToken=null,loginPending=null,loginDenied=null;
 const cache=new Map(),pending=new Map(),latestFleet=new Map(),previousFleet=new Map();
 async function rawRequest(path,method='GET'){
  return http.request({url:BASE+path,method,headers:{Accept:'application/json',...(method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(method==='POST'?{data:''}:{}),connectTimeout:8000,readTimeout:10000});
 }
 const transport=createTransport({request:rawRequest,now,...options});
 const request=transport.send;
 function parse(r){if(typeof r.data==='string'){try{return JSON.parse(r.data);}catch{return r.data.trim();}}return r.data;}
 async function login(token){
  if(authenticated&&sessionToken===token)return;
  if(loginPending){await loginPending;if(authenticated&&sessionToken===token)return;}
  if(loginDenied?.token===token&&loginDenied.until>now())throw loginDenied.error;
  const work=(async()=>{
   try{
    const r=await request('/Login/Autenticar?token='+encodeURIComponent(token),'POST');
    if(blockedResponse(r))throw failure('ACCESS_BLOCKED');
    if(r.status!==200)throw failure(httpReason(r.status));
    if(![true,'true'].includes(parse(r)))throw Error('AUTH_FAILED');
    authenticated=true;sessionToken=token;loginDenied=null;
   }catch(e){if(['AUTH','FORBIDDEN','ACCESS_BLOCKED','AUTH_FAILED'].includes(e.reason||e.message)){e.authentication=true;loginDenied={token,until:now()+60000,error:e};}throw e;}
  })();
  loginPending=work;try{await work;}finally{if(loginPending===work)loginPending=null;}
 }
 let directory=null,activeToken=null,epoch=0;
 function reset(){authenticated=false;sessionToken=null;loginDenied=null;cache.clear();pending.clear();directory=null;officialCache=null;latestFleet.clear();previousFleet.clear();activeToken=null;epoch++;transport.reset();}
 async function get(path,{stale=true}={}){
  const token=(await getToken()).trim();if(!token)throw Error('TOKEN_MISSING');
  if(activeToken!==null&&activeToken!==token)reset();activeToken=token;const generation=epoch;
  const key=path,old=cache.get(key),ttl=ttlFor(path),age=old?referenceAge(old.data,now()):null;
  if(old&&now()-old.at<ttl&&(ttl>30000||age===null||age<=2*ttl||now()-old.at<5000)){transport.cacheHit(path);return old.data;}
  if(pending.has(key)){transport.coalesce(path);return pending.get(key);}
  const work=(async()=>{
   try{
    await login(token);let r=await request(path);
    if(blockedResponse(r))throw failure('ACCESS_BLOCKED');
    if(r.status===401||r.status===403){authenticated=false;await login(token);r=await request(path);}
    if(blockedResponse(r))throw failure('ACCESS_BLOCKED');
    if(r.status!==200)throw failure(httpReason(r.status));
    const data=parse(r);
    if(!data||typeof data!=='object'||path==='/Posicao'&&!Array.isArray(data.l)||path.startsWith('/Posicao/Linha?')&&!Array.isArray(data.vs)||path.startsWith('/Previsao/Linha?')&&!Array.isArray(data.ps)||path.startsWith('/Previsao/Parada?')&&data.p!=null&&data.p.l!=null&&!Array.isArray(data.p.l))throw failure('INVALID_RESPONSE');
    if(generation===epoch){if(path==='/Posicao')fleetHistory(data.l,latestFleet,previousFleet);cache.set(key,{data,at:now()});if(cache.size>128)cache.delete(cache.keys().next().value);}
    return data;
   }catch(e){
    const limit=ttl>30000?0:180000;
    if(stale&&generation===epoch&&old&&limit&&now()-old.at<=limit&&(age===null||age<=300000)&&['NETWORK','RATE_LIMITED','SERVER_ERROR','CIRCUIT_OPEN','INVALID_RESPONSE'].includes(e.reason)){
     transport.staleHit(path);return {...old.data,_stale:true,_reason:e.reason};
    }
    throw e;
   }
  })();
  pending.set(key,work);try{return await work;}finally{if(pending.get(key)===work)pending.delete(key);}
 }
 async function primaryFleetFor(line){
  const code=String(line||'').toUpperCase(),cached=cache.get('/Posicao');
  if(!code||!directory||now()-directory.at>120000||cached&&now()-cached.at<15000){
   const root=await get('/Posicao');if(!root._stale)directory={at:now(),groups:root.l||[]};return root;
  }
  const groups=directory.groups.filter(g=>String(g.c).toUpperCase()===code);
  const ids=[...new Map(groups.map(g=>[String(g.cl),g])).values()];
  // Directional codes come exclusively from the official fleet response, not the GTFS direction.
  if(!ids.length||new Set(ids.map(g=>Number(g.sl))).size<2||ids.some(g=>!/^\d+$/.test(String(g.cl))))return get('/Posicao');
  try{
   const parts=await Promise.all(ids.map(async g=>{const data=await get('/Posicao/Linha?codigoLinha='+encodeURIComponent(g.cl),{stale:false});return {g,data};}));
   const refs=parts.map(x=>x.data.hr).filter(Boolean);
   const combined={hr:refs[0]??null,l:parts.map(({g,data})=>({...g,vs:data.vs}))};fleetHistory(combined.l,latestFleet,previousFleet);return combined;
  }catch(e){if(authBlocked(e))throw e;return get('/Posicao');}
 }
 // Resolve numerical direction codes from the official directory, or the official line search.
 // Never convert a GTFS line/direction ID into an Olho Vivo code.
 async function lineGroups(code,root){
  const known=[...new Map([...(root?.l||[]),...(directory?.groups||[])].filter(g=>lineKey(g.c)===lineKey(code)&&/^\d+$/.test(String(g.cl))&&[1,2].includes(Number(g.sl))).map(g=>[String(g.cl),g])).values()];
  if(new Set(known.map(g=>Number(g.sl))).size>=2)return known;
  const term=String(code).trim().toUpperCase().replace(/-\d{2}$/,'');
  let rows;try{rows=await get('/Linha/Buscar?termosBusca='+encodeURIComponent(term),{stale:false});}catch(e){if(known.length&&!authBlocked(e))return known;throw e;}
  const resolved=officialLineGroups(rows,code);
  return [...new Map([...known,...resolved].map(g=>[String(g.cl),g])).values()].slice(0,4);
 }
 async function scopedFleet(code,root){
  const groups=await lineGroups(code,root);
  if(!groups.length)return null;
  const batches=await boundedMap(groups,2,async g=>{
   let first=null,lastError=null;
   try{
    const d=await get('/Posicao/Linha?codigoLinha='+encodeURIComponent(g.cl),{stale:false});
    first={g:{...g,vs:d.vs.filter(v=>freshRaw(v,now()))},hr:d.hr,source:'LINE_POSITION'};
    if(first.g.vs.length)return first;
   }catch(e){lastError=e;if(authBlocked(e))return {error:e};}
   try{
    const d=await get('/Previsao/Linha?codigoLinha='+encodeURIComponent(g.cl),{stale:false});
    const p=predictionGroup(d,g,now());
    if(p)return {g:p,hr:d.hr,source:'LINE_PREDICTION'};
   }catch(e){lastError=e;}
   return first||{error:lastError||failure('INVALID_RESPONSE')};
  });
  const good=batches.filter(x=>x.g);if(!good.length)throw batches.find(x=>x.error)?.error||failure('UNAVAILABLE');
  const combined={hr:good.find(x=>x.hr)?.hr??null,l:good.map(x=>x.g),_source:good.some(x=>x.source==='LINE_PREDICTION')?'LINE_PREDICTION':'LINE_POSITION',_partial:good.length<groups.length};
  fleetHistory(combined.l,latestFleet,previousFleet);
  return combined;
 }
 async function fleetFor(line){
  let primary=null,error=null;
  try{primary=await primaryFleetFor(line);}catch(e){error=e;}
  if(!line){if(primary)return primary;throw error;}
  const matches=(primary?.l||[]).filter(g=>lineKey(g.c)===lineKey(line));
  if(primary&&!primary._stale&&matches.some(g=>(g.vs||[]).some(v=>freshRaw(v,now()))))return primary;
  if(authBlocked(error)){if(primary)return primary;throw error;}
  try{
   const local=await scopedFleet(line,primary);
   if(local&&(local.l.some(g=>g.vs.length)||!primary||primary._stale))return local;
  }catch(e){if(authBlocked(e)||!error)error=e;}
  if(primary)return primary;throw error||failure('UNAVAILABLE');
 }
 // A stop has a more efficient independent GPS feed than polling every line.
 // Reuse the same prediction request/cache that serves the arrivals screen.
 async function stopFleet(ids,codes){
  const wanted=new Set(codes.map(lineKey).filter(Boolean));
  if(!wanted.size)return {status:'NO_SCOPE',vehicles:[],available:0,total:0};
  let primary=null,error=null,verifiedStops=0,scopeFailed=false;
  try{primary=await fleetFor();}catch(e){error=e;}
  const base=deduplicateFleet(rawVehicles(primary?.l,now(),{fresh:true}).filter(v=>wanted.has(lineKey(v.line))).map(v=>({...v,source:'SPTrans',...(primary?._stale?{lastKnown:true}:{})})));
  const confirmed=new Set(base.filter(v=>!v.lastKnown).map(v=>lineKey(v.line)));
  const missing=new Set([...wanted].filter(code=>!confirmed.has(code)));
  const freshPrimary=!!primary&&!primary._stale;
  const rows=[...base];
  if(missing.size&&!authBlocked(error)){
   const catalog=await loadCatalog(),valid=[...new Set(ids.map(String))].filter(id=>/^\d+$/.test(id)&&catalog.stops[id]&&(!catalog.stops[id].source||catalog.stops[id].source==='SPTrans')).slice(0,6);
   const found=await boundedMap(valid,2,async id=>{
    try{
     const result=await get('/Previsao/Parada?codigoParada='+encodeURIComponent(id),{stale:false});
     const groups=stopPredictionGroups(result,id,catalog.stops[id],wanted,now());
     if(groups===null)return {error:failure('INVALID_RESPONSE')};
     return {groups};
    }catch(e){return {error:e};}
   });
   for(const item of found){if(!item.groups){scopeFailed=true;if(authBlocked(item.error)||!error)error=item.error;continue;}verifiedStops++;fleetHistory(item.groups,latestFleet,previousFleet);const vehicles=rawVehicles(item.groups,now(),{fresh:true});rows.push(...vehicles.map(v=>({...v,source:'SPTrans',gpsSource:'STOP_PREDICTION'})));vehicles.forEach(v=>confirmed.add(lineKey(v.line)));}
   // If the full fleet and the stop feed are unavailable or incomplete, use a bounded
   // number of line requests. A healthy empty stop response is not a reason to poll all lines.
   if((!freshPrimary||!primary.l.some(g=>(g.vs||[]).some(v=>freshRaw(v,now()))))&&!authBlocked(error)&&!verifiedStops){
    const targets=[...new Map(codes.map(c=>[lineKey(c),c])).entries()].filter(([k])=>!confirmed.has(k)).slice(0,3);
    const batches=await boundedMap(targets,2,async ([k,code])=>{
     try{return {k,data:await scopedFleet(code,primary)};}catch(e){return {k,error:e};}
    });
    for(const item of batches){if(!item.data){scopeFailed=true;if(authBlocked(item.error)||!error)error=item.error;continue;}if(!item.data._partial)confirmed.add(item.k);const vs=rawVehicles(item.data.l,now(),{fresh:true});rows.push(...vs.map(v=>({...v,source:'SPTrans',gpsSource:item.data._source})));vs.forEach(v=>confirmed.add(lineKey(v.line)));}
   }
  }
  const vehicles=deduplicateFleet(rows),available=freshPrimary||verifiedStops? wanted.size:confirmed.size;
  const state=freshPrimary||verifiedStops||confirmed.size?'ONLINE':vehicles.length?'DEGRADED':'UNAVAILABLE';
  return {status:state,vehicles,available,total:wanted.size,partial:state==='ONLINE'&&!freshPrimary&&(!verifiedStops&&confirmed.size<wanted.size||scopeFailed),...(state==='UNAVAILABLE'||state==='DEGRADED'?{reason:error?.reason||error?.message||primary?._reason||'NO_RECENT_GPS'}:{})};
 }
 let officialCache=null;
 async function officialStops(p){
  if(!officialCache||now()-officialCache.at>21600000){
   const corridors=await get('/Corredor'),stops=new Map();
   for(const c of corridors){for(const s of await get('/Parada/BuscarParadasPorCorredor?codigoCorredor='+encodeURIComponent(c.cc))){
    if(Number.isFinite(s.py)&&Number.isFinite(s.px))stops.set(String(s.cp),{id:String(s.cp),name:s.np,description:s.ed,lat:s.py,lon:s.px});
   }}
   officialCache={at:now(),stops:[...stops.values()]};
  }
  return {status:'ONLINE',stops:officialCache.stops.filter(s=>inside(s,p))};
 }
 async function arrivals(id,official,recover=false,location=null){
  if(!/^\d+$/.test(id))return {status:'NO_VERIFIED_STOP',reference:null,arrivals:[]};
  let root={},error=null,candidate=null;
  if(official&&recover){try{const catalog=await loadCatalog();const s=catalog.stops[id];if(s&&location&&Number.isFinite(location.lat)&&Number.isFinite(location.lon)&&distance(s,location)<=25)candidate=s;}catch{}}
  if(candidate)official=false;
  try{root=await get('/Previsao/Parada?codigoParada='+encodeURIComponent(id));}catch(e){error=e;if(!recover||official||['TOKEN_MISSING','AUTH_FAILED'].includes(e.message))throw e;}
  const p=root.p,empty={status:'NO_VERIFIED_STOP',reference:null,arrivals:[]};
  let c=null,stop=null,allowed=null;
  if(!official){
   c=await loadCatalog();stop=c.stops[id];if(!stop)return empty;
   allowed=new Set((c.byStop[id]||[]).map(([tid])=>c.lines[c.trips[tid]?.[0]]?.code).filter(Boolean).map(s=>String(s).trim().toUpperCase()));
  }
  const verified=!!p&&String(p.cp)===id&&(official||(Number.isFinite(p.py)&&Number.isFinite(p.px)&&distance(stop,{lat:p.py,lon:p.px})<=25));
  if(!verified&&(!recover||official))return empty;
  const rows=new Map();for(const v of officialRows(root,id,stop,allowed))upsertSptransArrival(rows,v,now());
  let fleet=null;
  if(recover&&c&&allowed.size){
   try{
    fleet=await fleetFor();
    if(!fleet._stale){
     const covered=officialServices([...rows.values()],now());
     const groups=(fleet.l||[]).filter(g=>!covered.has(arrivalServiceKey({code:g.c}))&&allowed.has(String(g.c).trim().toUpperCase())&&/^\d+$/.test(String(g.cl))&&(g.vs||[]).some(v=>confirmedSptransPrefix(v.p)&&!freshOfficialArrival(rows.get(confirmedSptransPrefix(v.p)),now())));
     const estimates=gpsArrivals(c,id,fleet.l,previousFleet,now(),[...rows.values()]);
     const possible=new Set(estimates.map(v=>String(v.lineId)));
     const chosen=[...new Map(groups.map(g=>[String(g.cl),g])).values()].sort((a,b)=>Number(possible.has(String(b.cl)))-Number(possible.has(String(a.cl)))).slice(0,4);
     await Promise.all(chosen.map(async g=>{
      let found=[];
      try{const data=await get('/Previsao/Linha?codigoLinha='+encodeURIComponent(g.cl),{stale:false});if(!data._stale)found=officialRows(data,id,stop,allowed,g);}catch{}
      if(!found.length&&verified){try{const data=await get('/Previsao?codigoParada='+encodeURIComponent(id)+'&codigoLinha='+encodeURIComponent(g.cl),{stale:false});if(!data._stale)found=officialRows(data,id,stop,allowed).filter(v=>String(v.lineId)===String(g.cl));}catch{}}
      for(const v of found)upsertSptransArrival(rows,v,now());
     }));
     // Resolve line predictions before allowing the GPS fallback. Never
     // add the raw fleet to a line already served by an official prediction.
     const coveredAfter=officialServices([...rows.values()],now());
     for(const v of estimates)if(!coveredAfter.has(arrivalServiceKey(v)))upsertSptransArrival(rows,v,now());
    }
   }catch{}
  }
  const values=chooseSptransArrivals([...rows.values()],now());
  return {status:values.length?(values.every(v=>v.stale)?'DEGRADED':'ONLINE'):error&&!fleet?'UNAVAILABLE':verified||fleet?'NO_PREDICTION':'NO_VERIFIED_STOP',reference:root.hr??null,arrivals:values,...(root._stale?{reason:root._reason}:{})};
 }
 async function api(path,p={}){
  try{
   if(path==='/metrics')return transport.snapshot();
   if(path==='/status'){
    const root=await fleetFor();let latest=null;
    for(const l of root.l||[])for(const v of l.vs||[]){const t=Date.parse(v.ta);if(Number.isFinite(t)&&t<=now()+15000&&(latest===null||t>latest))latest=t;}
    return {olhoVivo:root._stale?'DEGRADED':'ONLINE',reference:root.hr,latestCapturedAt:latest===null?null:new Date(latest).toISOString(),...(root._stale?{reason:root._reason}:{})};
   }
   if(path==='/vehicles'){
    const root=await fleetFor(p.line),vehicles=[];
    for(const l of root.l||[]){if(p.line&&lineKey(l.c)!==lineKey(p.line))continue;
     for(const v of l.vs||[]){if(!confirmedSptransPrefix(v.p)||p.prefix&&confirmedSptransPrefix(v.p)!==confirmedSptransPrefix(p.prefix))continue;if(!Number.isFinite(v.py)||!Number.isFinite(v.px))continue;
      const item={prefix:confirmedSptransPrefix(v.p),line:l.c,destination:l.lt0,direction:l.sl,lat:v.py,lon:v.px,capturedAt:v.ta,...(typeof v.a==='boolean'?{accessible:v.a}:{})};if(inside(item,p))vehicles.push({...item,...vehicleMotion(previousFleet.get(rowKey({code:l.c,prefix:v.p,direction:l.sl})),item,now())});
     }}
    return {status:root._stale?'DEGRADED':'ONLINE',reference:root.hr,vehicles:deduplicateFleet(vehicles),...(root._source?{gpsSource:root._source}:{}),...(root._partial?{partial:true}:{}),...(root._stale?{reason:root._reason}:{})};
   }
   if(path==='/official-stops')return await officialStops(p);
   const match=/^\/(official-stops|stops)\/([^/]+)\/arrivals$/.exec(path);
   if(match)return await arrivals(decodeURIComponent(match[2]),match[1]==='official-stops',p.recover===true||p.recover==='true',{lat:Number(p.lat),lon:Number(p.lon)});
   throw Error('UNAVAILABLE');
  }catch(e){const s=status(e),detail=e.reason?{reason:e.reason}:{};if(path==='/status')return {olhoVivo:s,...detail};if(path==='/vehicles')return {status:s,vehicles:[],...detail};if(path==='/official-stops')return {status:s,stops:[],...detail};return {status:s,arrivals:[],...detail};}
 }
 async function kmz(){
  const token=(await getToken()).trim();
  if(!token)throw Error('TOKEN_MISSING');
  const download=()=>http.request({url:BASE+'/KMZ',method:'GET',responseType:'arraybuffer',connectTimeout:8000,readTimeout:12000});
  await login(token);
  let response=await download();
  if([401,403].includes(response.status)){authenticated=false;await login(token);response=await download();}
  if(response.status!==200)throw Error('KMZ');
  return response.data;
 }
 return {api,reset,kmz,stopFleet};
}
