import {project} from './regional-eta.js';
const key=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().split(/\s+/).map(w=>({TERM:'TERMINAL',JD:'JARDIM',VL:'VILA',PQ:'PARQUE',EST:'ESTACAO',PCA:'PRACA',PR:'PRACA'}[w]||w)).join(' ');
const code=s=>String(s??'').trim().toUpperCase();
export function sptransEstimates(c,stopId,groups,previous,now,officialRows=[]){
 const stop=c.stops[stopId];if(!stop)return [];
 const paths=new Map();
 for(const [tid] of c.byStop[stopId]||[]){
  const t=c.trips[tid],line=t&&c.lines[t[0]];
  if(!line||line.source&&line.source!=='SPTrans'||!c.shapes?.[t[3]]||c.shapes[t[3]].length<2)continue;
  const id=JSON.stringify([t[0],t[1],t[2],t[3]]);
  if(!paths.has(id)){const projection=project(c.shapes[t[3]],stop);if(projection)paths.set(id,{lineId:t[0],code:line.code,destination:t[1],direction:t[2],points:c.shapes[t[3]],stop:projection});}
 }
 const official=new Set(officialRows.map(v=>JSON.stringify([code(v.code),String(v.prefix)])));
 const rows=new Map();
 for(const group of groups||[]){
  if(![1,2].includes(Number(group.sl)))continue;
  const candidates=[...paths.values()].filter(p=>code(p.code)===code(group.c)&&key(p.destination)===key(group.lt0)&&key(group.lt0));
  // Never assume GTFS 0/1 equals Olho Vivo 1/2 or use the origin as the destination.
  if(!candidates.length)continue;
  for(const raw of group.vs||[]){
   const prefix=String(raw.p??''),id=JSON.stringify([code(group.c),prefix]),stamp=Date.parse(raw.ta),age=(now-stamp)/1000;
   if(!prefix||official.has(id)||!Number.isFinite(age)||age< -15||age>150||!Number.isFinite(raw.py)||!Number.isFinite(raw.px))continue;
   const v={lat:raw.py,lon:raw.px},old=previous.get(JSON.stringify([group.c,prefix,String(group.sl)]));
   const dt=(stamp-Date.parse(old?.capturedAt))/1000;
   const matches=[];
   for(const p of candidates){
    const pos=project(p.points,v);if(!pos)continue;
    const remaining=p.stop.along-pos.along;
    if(remaining<0||remaining>15000)continue;
    let speed=15/3.6,observed=false;
    if(old&&dt>=10&&dt<=180){
     const prior=project(p.points,old);
     if(prior){
      const moved=pos.along-prior.along;
      if(moved< -35)continue;
      const measured=moved/dt;
      if(measured>=1&&measured<=22){speed=Math.max(2,Math.min(9,.65*measured+.35*speed));observed=true;}
     }
    }
    // Default commercial speed, not a measured traffic forecast; do not extrapolate a stopped bus indefinitely.
    const seconds=Math.max(60,remaining/speed-Math.min(Math.max(age,0),30));
    if(seconds>3600)continue;
    matches.push({p,remaining,seconds,error:pos.error+p.stop.error,observed});
   }
   matches.sort((a,b)=>a.error-b.error);
   const best=matches[0];if(!best||matches.some(m=>m!==best&&m.error<best.error+25&&(Math.abs(m.remaining-best.remaining)>150||String(m.p.direction)!==String(best.p.direction))))continue;
   const row={source:'SPTrans',estimated:true,code:group.c,prefix,direction:group.sl,lineId:group.cl,catalogLineId:best.p.lineId,gtfsDirection:best.p.direction,destination:best.p.destination,capturedAt:raw.ta,etaAt:new Date(now+best.seconds*1000).toISOString(),observedSpeed:best.observed};
   if(!rows.has(id)||Date.parse(row.capturedAt)>Date.parse(rows.get(id).capturedAt))rows.set(id,row);
  }
 }
 return [...rows.values()].sort((a,b)=>Date.parse(a.etaAt)-Date.parse(b.etaAt));
}
export function recordSptransFleet(groups,latest,previous){
 for(const l of groups||[])for(const v of l.vs||[]){
  if(v.p==null||!Number.isFinite(v.py)||!Number.isFinite(v.px)||!Number.isFinite(Date.parse(v.ta)))continue;
  const id=JSON.stringify([l.c,String(v.p),String(l.sl)]),old=latest.get(id);
  if(!old||Date.parse(v.ta)>Date.parse(old.capturedAt)){
   if(old)previous.set(id,old);
   latest.set(id,{lat:v.py,lon:v.px,capturedAt:v.ta});
  }
 }
 while(latest.size>25000){const id=latest.keys().next().value;latest.delete(id);previous.delete(id);}
}
