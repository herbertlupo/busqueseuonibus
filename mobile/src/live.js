import {distance,inside} from './catalog.js';
const BASE='https://api.olhovivo.sptrans.com.br/v2.1';
const status=e=>['TOKEN_MISSING','AUTH_FAILED'].includes(e.message)?e.message:'UNAVAILABLE';
export function makeLive(http,getToken,loadCatalog,now=()=>Date.now()){
 let authenticated=false,sessionToken=null,loginPending=null;
 const cache=new Map(),pending=new Map();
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
 function reset(){authenticated=false;sessionToken=null;cache.clear();pending.clear();}
 async function get(path){
  const token=(await getToken()).trim();if(!token)throw Error('TOKEN_MISSING');
  const key=token+'|'+path,old=cache.get(key);if(old&&now()-old.at<30000)return old.data;
  if(pending.has(key))return pending.get(key);
  const work=(async()=>{
   await login(token);let r=await request(path);
   if(r.status===401||r.status===403){authenticated=false;await login(token);r=await request(path);}
   if(r.status!==200)throw Error('HTTP_ERROR');
   const data=parse(r);if(!data||typeof data!=='object')throw Error('INVALID_RESPONSE');
   cache.set(key,{data,at:now()});if(cache.size>128)cache.delete(cache.keys().next().value);return data;
  })();
  pending.set(key,work);try{return await work;}finally{if(pending.get(key)===work)pending.delete(key);}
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
 async function arrivals(id,official){
  if(!/^\d+$/.test(id))return {status:'NO_VERIFIED_STOP',reference:null,arrivals:[]};
  const root=await get('/Previsao/Parada?codigoParada='+encodeURIComponent(id)),p=root.p;
  const empty={status:'NO_VERIFIED_STOP',reference:null,arrivals:[]};
  if(!p||String(p.cp)!==id)return empty;
  let allowed=null;
  if(!official){
   const c=await loadCatalog(),s=c.stops[id];
   if(!s||!Number.isFinite(p.py)||!Number.isFinite(p.px)||distance(s,{lat:p.py,lon:p.px})>25)return empty;
   allowed=new Set((c.byStop[id]||[]).map(([tid])=>c.lines[c.trips[tid]?.[0]]?.code));
  }
  const a=(p.l||[]).filter(l=>!allowed||allowed.has(l.c)).flatMap(l=>(l.vs||[]).map(v=>({code:l.c,destination:l.lt0,direction:l.sl,lineId:l.cl,prefix:String(v.p),time:v.t,capturedAt:v.ta})));
  return {status:a.length?'ONLINE':'NO_PREDICTION',reference:root.hr,arrivals:a};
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
