import {project} from './regional-eta.js';
const etaNorm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().split(/\s+/).map(w=>({TERM:'TERMINAL',JD:'JARDIM',VL:'VILA',PQ:'PARQUE',EST:'ESTACAO',PCA:'PRACA',PR:'PRACA'}[w]||w)).join(' ');
const etaCode=s=>String(s??'').trim().toUpperCase();
export function arrivalCandidates(c,id){
 const paths=new Map();
 for(const [tid] of c.byStop[id]||[]){
  const t=c.trips[tid],l=t&&c.lines[t[0]],pts=t&&c.shapes?.[t[3]];
  if(!l||l.source&&l.source!=='SPTrans'||!pts||pts.length<2)continue;
  const k=JSON.stringify([t[0],t[1],t[2],t[3]]);
  if(!paths.has(k))paths.set(k,{lineId:t[0],code:etaCode(l.code),destination:t[1],direction:t[2],pts,stop:project(pts,c.stops[id])});
 }
 return [...paths.values()].filter(x=>x.stop);
}
export const rowKey=v=>JSON.stringify([etaCode(v.code),String(v.prefix),String(v.direction)]);
export function fleetHistory(groups,latest,previous){
 for(const l of groups||[])for(const v of l.vs||[]){
  const stamp=Date.parse(v.ta),key=rowKey({code:l.c,prefix:v.p,direction:l.sl});
  if(v.p==null||!Number.isFinite(stamp)||!Number.isFinite(v.py)||!Number.isFinite(v.px))continue;
  const old=latest.get(key);
  if(!old||stamp>Date.parse(old.capturedAt)){if(old)previous.set(key,old);latest.delete(key);latest.set(key,{lat:v.py,lon:v.px,capturedAt:v.ta});}
 }
 while(latest.size>25000){const key=latest.keys().next().value;latest.delete(key);previous.delete(key);}
}
const validClock=s=>/^([01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(String(s??''));
export function officialRows(root,id,stop,allowed,group=null){
 const p=group?(root.ps||[]).find(p=>String(p.cp)===String(id)):root.p;
 if(!p||String(p.cp)!==String(id)||stop&&(!Number.isFinite(p.py)||!Number.isFinite(p.px)||Math.hypot((p.py-stop.lat)*111195,(p.px-stop.lon)*111195*Math.cos(stop.lat*Math.PI/180))>25))return [];
 const groups=group?[{...group,vs:p.vs||[]}]:p.l||[];
 return groups.filter(l=>!allowed||allowed.has(etaCode(l.c))).flatMap(l=>(l.vs||[]).filter(v=>v.p!=null&&String(v.p).trim()&&validClock(v.t)).map(v=>({code:l.c,destination:l.lt0,direction:l.sl,lineId:l.cl,prefix:String(v.p),time:v.t,capturedAt:v.ta,reference:root.hr,...(root._stale?{stale:true}:{})})));
}
export function gpsArrivals(c,id,groups,previous,now,official=[]){
 const paths=arrivalCandidates(c,id),seen=new Set(official.map(rowKey)),out=new Map();
 for(const g of groups||[]){
  const options=paths.filter(p=>p.code===etaCode(g.c)&&etaNorm(p.destination)===etaNorm(g.lt0)&&etaNorm(g.lt0));
  if(!options.length||![1,2].includes(Number(g.sl)))continue;
  for(const raw of g.vs||[]){
   const stamp=Date.parse(raw.ta),age=(now-stamp)/1000,key=rowKey({code:g.c,prefix:raw.p,direction:g.sl});
   if(raw.p==null||seen.has(key)||!Number.isFinite(age)||age< -15||age>150||!Number.isFinite(raw.py)||!Number.isFinite(raw.px))continue;
   const v={lat:raw.py,lon:raw.px},old=previous.get(key),dt=(stamp-Date.parse(old?.capturedAt))/1000,candidates=[];
   for(const p of options){
    const here=project(p.pts,v);if(!here)continue;
    const remaining=p.stop.along-here.along;if(remaining<0||remaining>12000)continue;
    let speed=15/3.6,observed=false;
    if(old&&dt>=10&&dt<=180){const before=project(p.pts,old);if(before){
     const moved=here.along-before.along;
     if(moved< -35)continue;
     if(moved>=15&&moved/dt<=22){speed=Math.max(2,Math.min(10,.65*moved/dt+.35*speed));observed=true;}
    }}
    const seconds=Math.max(60,remaining/speed-Math.min(30,Math.max(0,age)));
    if(seconds>3600)continue;
    candidates.push({p,remaining,seconds,observed,error:here.error+p.stop.error});
   }
   candidates.sort((a,b)=>a.error-b.error);
   const best=candidates[0];if(!best||candidates.some(x=>x!==best&&x.error<best.error+25&&(Math.abs(x.remaining-best.remaining)>150||String(x.p.direction)!==String(best.p.direction))))continue;
   const row={source:'SPTrans',estimated:true,estimateMethod:best.observed?'GPS_MOVEMENT':'GPS_AVERAGE',code:g.c,prefix:String(raw.p),direction:g.sl,lineId:g.cl,catalogLineId:best.p.lineId,gtfsDirection:best.p.direction,destination:best.p.destination,capturedAt:raw.ta,etaAt:new Date(now+best.seconds*1000).toISOString()};
   if(!out.has(key)||Date.parse(out.get(key).capturedAt)<stamp)out.set(key,row);
  }
 }
 return [...out.values()].sort((a,b)=>Date.parse(a.etaAt)-Date.parse(b.etaAt));
}
