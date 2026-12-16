import {deduplicateFleet,canonicalPrefix} from './vehicle-identity.js';
import {vehicleMotion} from './transit-enhancements.js';
import {distance,inside} from './catalog.js';
import {fleetHistory,officialRows,gpsArrivals,rowKey} from './sptrans-arrivals.js';
import {createTransport,ttlFor,referenceAge,failure,httpReason} from './live-resilience.js';
const BASE='https://api.olhovivo.sptrans.com.br/v2.1';
const status=e=>['TOKEN_MISSING','AUTH_FAILED'].includes(e.message)?e.message:'UNAVAILABLE';
export function makeLive(http,getToken,loadCatalog,now=()=>Date.now(),options={}){
 let authenticated=false,sessionToken=null,loginPending=null;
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
  const work=(async()=>{const r=await request('/Login/Autenticar?token='+encodeURIComponent(token),'POST');if(r.status!==200||![true,'true'].includes(parse(r)))throw Error('AUTH_FAILED');authenticated=true;sessionToken=token;})();
  loginPending=work;try{await work;}finally{if(loginPending===work)loginPending=null;}
 }
 let directory=null,activeToken=null,epoch=0;
 function reset(){authenticated=false;sessionToken=null;cache.clear();pending.clear();directory=null;officialCache=null;latestFleet.clear();previousFleet.clear();activeToken=null;epoch++;transport.reset();}
 async function get(path,{stale=true}={}){
  const token=(await getToken()).trim();if(!token)throw Error('TOKEN_MISSING');
  if(activeToken!==null&&activeToken!==token)reset();activeToken=token;const generation=epoch;
  const key=path,old=cache.get(key),ttl=ttlFor(path),age=old?referenceAge(old.data,now()):null;
  if(old&&now()-old.at<ttl&&(ttl>30000||age===null||age<=2*ttl||now()-old.at<5000)){transport.cacheHit(path);return old.data;}
  if(pending.has(key)){transport.coalesce(path);return pending.get(key);}
  const work=(async()=>{
   try{
    await login(token);let r=await request(path);
    if(r.status===401||r.status===403){authenticated=false;await login(token);r=await request(path);}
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
 async function fleetFor(line){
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
  }catch{return get('/Posicao');}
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
  const rows=new Map(officialRows(root,id,stop,allowed).map(v=>[rowKey(v),v]));
  let fleet=null;
  if(recover&&c&&allowed.size){
   try{
    fleet=await fleetFor();
    if(!fleet._stale){
     const groups=(fleet.l||[]).filter(g=>allowed.has(String(g.c).trim().toUpperCase())&&/^\d+$/.test(String(g.cl))&&(g.vs||[]).some(v=>!rows.has(rowKey({code:g.c,prefix:v.p,direction:g.sl}))));
     const estimates=gpsArrivals(c,id,groups,previousFleet,now(),[...rows.values()]);
     const possible=new Set(estimates.map(v=>String(v.lineId)));
     const chosen=[...new Map(groups.map(g=>[String(g.cl),g])).values()].sort((a,b)=>Number(possible.has(String(b.cl)))-Number(possible.has(String(a.cl)))).slice(0,4);
     await Promise.all(chosen.map(async g=>{
      let found=[];
      try{const data=await get('/Previsao/Linha?codigoLinha='+encodeURIComponent(g.cl),{stale:false});if(!data._stale)found=officialRows(data,id,stop,allowed,g);}catch{}
      if(!found.length&&verified){try{const data=await get('/Previsao?codigoParada='+encodeURIComponent(id)+'&codigoLinha='+encodeURIComponent(g.cl),{stale:false});if(!data._stale)found=officialRows(data,id,stop,allowed).filter(v=>String(v.lineId)===String(g.cl));}catch{}}
      for(const v of found){const k=rowKey(v);if(!rows.has(k)||rows.get(k).stale)rows.set(k,v);}
     }));
     for(const v of estimates)if(!rows.has(rowKey(v)))rows.set(rowKey(v),v);
    }
   }catch{}
  }
  const values=[...rows.values()];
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
    for(const l of root.l||[]){if(p.line&&String(l.c).toLowerCase()!==String(p.line).toLowerCase())continue;
     for(const v of l.vs||[]){if(!canonicalPrefix(v.p)||p.prefix&&canonicalPrefix(v.p)!==canonicalPrefix(p.prefix))continue;if(!Number.isFinite(v.py)||!Number.isFinite(v.px))continue;
      const item={prefix:String(v.p),line:l.c,destination:l.lt0,direction:l.sl,lat:v.py,lon:v.px,capturedAt:v.ta,...(typeof v.a==='boolean'?{accessible:v.a}:{})};if(inside(item,p))vehicles.push({...item,...vehicleMotion(previousFleet.get(rowKey({code:l.c,prefix:v.p,direction:l.sl})),item,now())});
     }}
    return {status:root._stale?'DEGRADED':'ONLINE',reference:root.hr,vehicles:deduplicateFleet(vehicles),...(root._stale?{reason:root._reason}:{})};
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
 return {api,reset,kmz};
}
