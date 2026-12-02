import {distance,inside} from './catalog.js';
import {sptransEstimates,recordSptransFleet} from './sptrans-eta.js';
const BASE='https://api.olhovivo.sptrans.com.br/v2.1';
const headsignKey=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().split(/\s+/).map(w=>({TERM:'TERMINAL',JD:'JARDIM',VL:'VILA',PQ:'PARQUE',EST:'ESTACAO',PCA:'PRACA'}[w]||w)).join(' ');
export function stopHeadsigns(c,id){
 const out=new Map();
 for(const [tid] of c.byStop[id]||[]){
  const t=c.trips[tid],line=t&&c.lines[t[0]];
  if(!line||line.source&&line.source!=='SPTrans')continue;
  const code=line.code,key=headsignKey(t[1]);if(!key)continue;
  const names=out.get(code)||new Map();names.set(key,t[1]);out.set(code,names);
 }
 return out;
}
export function stopDestination(names,line,verified=false){
 const raw=headsignKey(line.lt0),origin=headsignKey(line.lt1);
 if(!names?.size)return null;
 if(names.has(raw))return names.get(raw);
 if(names.size===1&&origin&&raw!==origin&&names.has(origin))return verified?names.get(origin):null;
 return String(line.lt0||'').trim()||null;
}
export function upcomingPrediction(reference,arrival,now){
 const clock=s=>{const m=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(s??''));return m?Number(m[1])*60+Number(m[2]):null;};
 const r=clock(reference),a=clock(arrival);
 if(r===null||a===null)return false;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const current=Number(parts.find(p=>p.type==='hour').value)*60+Number(parts.find(p=>p.type==='minute').value);
 const wrap=n=>((n+720)%1440+1440)%1440-720;
 const elapsed=wrap(current-r),wait=wrap(a-r);
 return elapsed>=-1&&elapsed<=3&&wait>=Math.max(0,elapsed);
}
const status=e=>['TOKEN_MISSING','AUTH_FAILED'].includes(e.message)?e.message:'UNAVAILABLE';
export function makeLive(http,getToken,loadCatalog,now=()=>Date.now()){
 let authenticated=false,sessionToken=null,loginPending=null;
 const cache=new Map(),pending=new Map(),latestFleet=new Map(),previousFleet=new Map();
 async function request(path,method='GET'){
  return http.request({url:BASE+path,method,headers:{Accept:'application/json',...(method==='POST'?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(method==='POST'?{data:''}:{}),connectTimeout:12000,readTimeout:15000});
 }
 function parse(r){if(typeof r.data==='string'){try{return JSON.parse(r.data);}catch{return r.data.trim();}}return r.data;}
 async function login(token){
  if(authenticated&&sessionToken===token)return;
  if(loginPending){await loginPending;if(authenticated&&sessionToken===token)return;}
  const work=(async()=>{const r=await request('/Login/Autenticar?token='+encodeURIComponent(token),'POST');if(r.status!==200||![true,'true'].includes(parse(r)))throw Error('AUTH_FAILED');authenticated=true;sessionToken=token;})();
  loginPending=work;try{await work;}finally{if(loginPending===work)loginPending=null;}
 }
 function reset(){authenticated=false;sessionToken=null;cache.clear();pending.clear();latestFleet.clear();previousFleet.clear();}
 async function get(path){
  const token=(await getToken()).trim();if(!token)throw Error('TOKEN_MISSING');
  const key=token+'|'+path,old=cache.get(key);if(old&&now()-old.at<30000)return old.data;
  if(pending.has(key))return pending.get(key);
  const work=(async()=>{
   await login(token);let r=await request(path);
   if(r.status===401||r.status===403){authenticated=false;await login(token);r=await request(path);}
   if(r.status!==200)throw Error('HTTP_ERROR');
   const data=parse(r);if(!data||typeof data!=='object')throw Error('INVALID_RESPONSE');
   if(path==='/Posicao')recordSptransFleet(data.l,latestFleet,previousFleet);
   cache.set(key,{data,at:now()});if(cache.size>128)cache.delete(cache.keys().next().value);return data;
  })();
  pending.set(key,work);try{return await work;}finally{if(pending.get(key)===work)pending.delete(key);}
 }
 let officialCache=null;
 const directionalStops=new Map(),directionalPending=new Map();
 async function verifiedDirectionStop(line,id){
  const code=String(line.cl??'');if(!/^\d+$/.test(code)||![1,2].includes(Number(line.sl)))return null;
  const old=directionalStops.get(code);
  if(old&&now()-old.at<21600000)return old.ids.has(id);
  if(!directionalPending.has(code)){
   const work=(async()=>{try{
    const rows=await get('/Parada/BuscarParadasPorLinha?codigoLinha='+encodeURIComponent(code));
    if(!Array.isArray(rows))return null;
    const ids=new Set(rows.map(p=>String(p.cp)));directionalStops.set(code,{ids,at:now()});
    while(directionalStops.size>128)directionalStops.delete(directionalStops.keys().next().value);
    return ids;
   }catch{return null;}})();
   directionalPending.set(code,work);
   work.then(()=>directionalPending.delete(code),()=>directionalPending.delete(code));
  }
  const ids=await directionalPending.get(code);return ids===null?null:ids.has(id);
 }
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
 async function arrivals(id,official){
  if(!/^\d+$/.test(id))return {status:'NO_VERIFIED_STOP',reference:null,arrivals:[]};
  let root={},predictionFailed=false;
  try{root=await get('/Previsao/Parada?codigoParada='+encodeURIComponent(id));}catch(e){if(official||status(e)!=='UNAVAILABLE')throw e;predictionFailed=true;}
  const p=root.p,empty={status:'NO_VERIFIED_STOP',reference:null,arrivals:[]};
  let allowed=null,headsigns=null,c=null,fleet=null;
  if(!official){
   c=await loadCatalog();const s=c.stops[id];if(!s)return empty;
   headsigns=stopHeadsigns(c,id);allowed=new Set(headsigns.keys());
  }
  const verified=!!p&&String(p.cp)===id&&(official||(Number.isFinite(p.py)&&Number.isFinite(p.px)&&distance(c.stops[id],{lat:p.py,lon:p.px})<=25));
  if(official&&!verified)return empty;
  const groups=(verified?p.l||[]:[]).filter(l=>!allowed||allowed.has(l.c)).map(l=>({...l,reference:root.hr}));
  const conflicts=groups.filter(l=>headsigns&&stopDestination(headsigns.get(l.c),l)===null&&headsigns.get(l.c)?.has(headsignKey(l.lt1))).slice(0,4);
  const memberships=new Map(await Promise.all(conflicts.map(async l=>[l,await verifiedDirectionStop(l,id)])));
  // If a direction has no usable stop prediction, ask the official per-stop/per-line
  // endpoint using the directional code (cl), not the public line number.
  if(headsigns&&headsigns.size){
   try{
    fleet=await get('/Posicao');const candidates=new Map();
    for(const l of fleet.l||[]){
     const names=headsigns.get(l.c),cl=String(l.cl??'');
     if(!names?.size||!/^\d+$/.test(cl)||!Array.isArray(l.vs)||!l.vs.length)continue;
     if(!names.has(headsignKey(l.lt0))&&!names.has(headsignKey(l.lt1)))continue;
     if(groups.some(g=>String(g.cl)===cl&&memberships.get(g)!==false&&(g.vs||[]).some(v=>v.p!=null&&upcomingPrediction(g.reference,v.t,now()))))continue;
     candidates.set(cl,l);
    }
    const recovered=await Promise.all([...candidates].slice(0,8).map(async ([cl,l])=>{try{
     if(await verifiedDirectionStop(l,id)===false)return [];
     const res=await get('/Previsao?codigoParada='+encodeURIComponent(id)+'&codigoLinha='+encodeURIComponent(cl));
     if(String(res.p?.cp)!==id)return [];
     return (res.p.l||[]).filter(g=>String(g.cl)===cl&&g.c===l.c&&Number(g.sl)===Number(l.sl)).map(g=>({...g,reference:res.hr}));
    }catch{return [];}}));
    for(const g of recovered.flat()){
     const membership=await verifiedDirectionStop(g,id);if(membership===false)continue;
     memberships.set(g,membership);groups.push(g);
    }
   }catch{}
  }
  const a=groups.flatMap(l=>{
   if(memberships.get(l)===false)return [];
   const confirmed=headsigns?stopDestination(headsigns.get(l.c),l,memberships.get(l)===true):String(l.lt0||'').trim();
   const destination=confirmed||String(l.lt0||'').trim()||'Sentido não informado';
   return (l.vs||[]).filter(v=>v.p!=null&&String(v.p).trim()!==''&&upcomingPrediction(l.reference,v.t,now())).map(v=>({code:l.c,destination,direction:l.sl,lineId:l.cl,prefix:String(v.p),time:v.t,reference:l.reference,capturedAt:v.ta,...(!confirmed?{directionUnverified:true}:{})}));
  });
  const unique=new Map();for(const v of a){const key=JSON.stringify([v.code,v.direction,v.prefix]);unique.set(key,v);}
  if(c&&fleet){for(const v of sptransEstimates(c,id,fleet.l,previousFleet,now(),[...unique.values()]))unique.set(JSON.stringify([v.code,v.direction,v.prefix]),v);}
  return {status:unique.size?'ONLINE':predictionFailed&&!fleet?'UNAVAILABLE':verified||fleet?'NO_PREDICTION':'NO_VERIFIED_STOP',reference:root.hr??null,arrivals:[...unique.values()]};
 }
 async function api(path,p={}){
  try{
   if(path==='/status'){
    const root=await get('/Posicao');let latest=null;
    for(const l of root.l||[])for(const v of l.vs||[]){const t=Date.parse(v.ta);if(Number.isFinite(t)&&t<=now()+15000&&(latest===null||t>latest))latest=t;}
    return {olhoVivo:'ONLINE',reference:root.hr,latestCapturedAt:latest===null?null:new Date(latest).toISOString()};
   }
   if(path==='/vehicles'){
    const root=await get('/Posicao'),vehicles=[];
    for(const l of root.l||[]){if(p.line&&String(l.c).toLowerCase()!==String(p.line).toLowerCase())continue;
     for(const v of l.vs||[]){if(p.prefix&&String(v.p)!==String(p.prefix))continue;if(!Number.isFinite(v.py)||!Number.isFinite(v.px))continue;
      const item={prefix:String(v.p),line:l.c,destination:l.lt0,direction:l.sl,lat:v.py,lon:v.px,capturedAt:v.ta};if(inside(item,p))vehicles.push(item);
     }}
    return {status:'ONLINE',reference:root.hr,vehicles};
   }
   if(path==='/official-stops')return await officialStops(p);
   const match=/^\/(official-stops|stops)\/([^/]+)\/arrivals$/.exec(path);
   if(match)return await arrivals(decodeURIComponent(match[2]),match[1]==='official-stops');
   throw Error('UNAVAILABLE');
  }catch(e){const s=status(e);if(path==='/status')return {olhoVivo:s};if(path==='/vehicles')return {status:s,vehicles:[]};if(path==='/official-stops')return {status:s,stops:[]};return {status:s,arrivals:[]};}
 }
 return {api,reset};
}
