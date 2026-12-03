import {resolveSptransToken} from '../../mobile/src/sptrans-config.js';
import {makeLive} from '../../mobile/src/live.js';
import {readFileSync} from 'node:fs';
const token=resolveSptransToken(process.env.SPTRANS_TOKEN||'');
const catalog=JSON.parse(readFileSync(process.argv[2],'utf8'));
const base='https://api.olhovivo.sptrans.com.br/v2.1';
const cookies=new Map(),calls=new Map();
const http={async request(o){
 const u=new URL(o.url);if(!o.url.startsWith(base+'/'))throw Error('INVALID_ENDPOINT');
 const path=u.pathname.slice('/v2.1'.length);let response;
 try{response=await fetch(o.url,{method:o.method,headers:{...o.headers,...(cookies.size?{Cookie:[...cookies.values()].join('; ')}:{})},...(o.method==='POST'?{body:''}:{}),redirect:'error',signal:AbortSignal.timeout(12000)});}catch{console.log(JSON.stringify({endpoint:path,status:'NETWORK'}));throw Error('NETWORK');}
 for(const c of response.headers.getSetCookie()){const pair=c.split(';')[0];cookies.set(pair.split('=')[0],pair);}
 let data;try{data=await response.json();}catch{data=null;}
 const key=path+'|'+response.status;calls.set(key,(calls.get(key)||0)+1);
 return {status:response.status,data,headers:Object.fromEntries(response.headers)};
}};
const live=makeLive(http,async()=>token,async()=>catalog);
const health=await live.api('/status');
console.log(JSON.stringify({health:health.olhoVivo,reference:health.reference,latestCapturedAt:health.latestCapturedAt}));
if(health.olhoVivo!=='ONLINE')process.exitCode=1;
if(health.olhoVivo==='ONLINE'){
 const target={lat:-23.60,lon:-46.68};
 for(const code of ['5106-21','477P-10']){
  const fleet=await live.api('/vehicles',{line:code});
  const ids=new Set(Object.entries(catalog.lines).filter(([,l])=>l.code===code).map(([id])=>id));
  const relevant=Object.entries(catalog.byStop).filter(([,list])=>list.some(([tid])=>ids.has(catalog.trips[tid]?.[0]))).map(([id])=>({id,...catalog.stops[id]})).filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon));
  relevant.sort((a,b)=>Math.hypot(a.lat-target.lat,a.lon-target.lon)-Math.hypot(b.lat-target.lat,b.lon-target.lon));
  console.log(JSON.stringify({line:code,fleetStatus:fleet.status,vehicles:fleet.vehicles?.length||0,directions:[...new Set(fleet.vehicles?.map(v=>v.direction))],catalogStops:relevant.length}));
  for(const stop of relevant.slice(0,2)){
   const official=await live.api('/stops/'+encodeURIComponent(stop.id)+'/arrivals');
   const combined=await live.api('/stops/'+encodeURIComponent(stop.id)+'/arrivals',{recover:true});
   const filter=x=>(x.arrivals||[]).filter(v=>v.code===code);
   console.log(JSON.stringify({line:code,stopId:stop.id,stopName:stop.name,originalStatus:official.status,officialCount:filter(official).length,combinedStatus:combined.status,combinedOfficial:filter(combined).filter(v=>!v.estimated).length,gpsEstimates:filter(combined).filter(v=>v.estimated).length}));
  }
 }
}
console.log(JSON.stringify({httpStatuses:Object.fromEntries(calls),metrics:await live.api('/metrics')}));
