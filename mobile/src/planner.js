import {distance} from './catalog.js';
import {legGeometry} from './journey-geometry.js';

const WALK_SPEED=75, MAX_WALK=1500, MAX_TRANSFER_WALK=650;
// A small connection allowance, distinct from walking and waiting.
const transferBuffer=m=>m<15?1:m<=200?2:3;
const walk=m=>Math.ceil(m*1.25/WALK_SPEED);
const nearby=(c,p)=>Object.values(c.stops).map(s=>({s,m:distance(p,s)})).filter(x=>x.m<=MAX_WALK).sort((a,b)=>a.m-b.m);
const indexes=new WeakMap();
function indexCatalog(c){
 if(indexes.has(c))return indexes.get(c);
 const index=new Map();
 for(const [sid,calls] of Object.entries(c.byStop))for(const [tid,offset,sequence,departure] of calls){
  if(!c.trips[tid]||!Number.isFinite(offset)||!c.stops[sid])continue;
  if(!index.has(tid))index.set(tid,[]);
  index.get(tid).push({sid,offset,departure:Number.isFinite(departure)?departure:offset,sequence:sequence??offset});
 }
 for(const list of index.values())list.sort((a,b)=>a.sequence-b.sequence);
 indexes.set(c,index);return index;
}
function clock(now){
 const d=new Date(now-10800000),day=d.toISOString().slice(0,10);
 return Date.parse(day+'T00:00:00-03:00');
}
export function waitMinutes(c,tid,offset,at){
 const t=c.trips[tid],service=c.services[t[4]];
 let best=Infinity;
 for(const day of [-1,0,1]){
  const base=clock(at)+day*86400000,d=new Date(base-10800000),key=d.toISOString().slice(0,10).replaceAll('-','');
  const exception=c.serviceExceptions?.[t[4]]?.[key];
  const active=exception===1||(exception!==2&&service&&key>=service[0]&&key<=service[1]&&service[(d.getUTCDay()+6)%7+2]);
  if(!active)continue;
  const frequencies=c.frequencies[tid]||[];
  const departures=c.scheduledDepartures?.[tid];
  if(departures?.length){
   const threshold=(at-base)/1000-offset;let lo=0,hi=departures.length;
   while(lo<hi){const mid=(lo+hi)>>>1;if(departures[mid]<threshold)lo=mid+1;else hi=mid;}
   if(lo<departures.length)best=Math.min(best,(base+(departures[lo]+offset)*1000-at)/60000);
  }
  if(!frequencies.length&&Number.isFinite(c.scheduledStarts?.[tid])){
   const departure=base+(c.scheduledStarts[tid]+offset)*1000;
   if(departure>=at)best=Math.min(best,(departure-at)/60000);
  }
  for(const [s,e,h,exact] of frequencies){
   if(h<=0||e<=s)continue;
   const first=base+(s+offset)*1000,end=base+(e+offset)*1000;
   if(at>=end)continue;
   const expected=at<first?first:exact===1?first+Math.ceil((at-first)/(h*1000))*h*1000:at+h*500;
   if(expected<end)best=Math.min(best,(expected-at)/60000);
  }
 }
 return Number.isFinite(best)&&best<=90?Math.ceil(best):null;
}
const ride=(from,to)=>Math.ceil((to.offset-from.departure)/60);
const lineKey=(c,tid)=>{const t=c.trips[tid],l=c.lines[t[0]];return l.id+'|'+t[2]+'|'+t[1];};
const gridSize=.004;
const cell=(lat,lon)=>Math.floor(lat/gridSize)+':'+Math.floor(lon/gridSize);
function spatialGrid(c,ids){
 const grid=new Map();
 for(const id of ids){const s=c.stops[id],key=cell(s.lat,s.lon);if(!grid.has(key))grid.set(key,[]);grid.get(key).push(s);}
 return grid;
}
function transferStops(grid,s){
 const out=[],x=Math.floor(s.lat/gridSize),y=Math.floor(s.lon/gridSize);
 for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)for(const t of grid.get((x+i)+':'+(y+j))||[]){
  const m=distance(s,t);if(m<=MAX_TRANSFER_WALK)out.push({sid:t.id,m});
 }
 return out;
}
export function planTrips(c,origin,dest,now=Date.now(),{limit=8}={}){
 if(![origin.lat,origin.lon,dest.lat,dest.lon].every(Number.isFinite))throw Error('Coordenadas inválidas');
 const starts=nearby(c,origin),ends=nearby(c,dest),idx=indexCatalog(c),routes=new Map();
 const startMap=new Map(starts.map(x=>[x.s.id,x])),endMap=new Map(ends.map(x=>[x.s.id,x]));
 const firstTrips=new Set(),lastTrips=new Set();
 for(const a of starts)for(const [tid] of c.byStop[a.s.id]||[])if(idx.has(tid))firstTrips.add(tid);
 for(const b of ends)for(const [tid] of c.byStop[b.s.id]||[])if(idx.has(tid))lastTrips.add(tid);
 const nextBoards=new Map();
 for(const tid of lastTrips){
  const calls=idx.get(tid);let bestEnd=null;
  for(let i=calls.length-1;i>=0;i--){
   const p=calls[i];
   if(bestEnd&&bestEnd.to.offset>p.departure){
    if(!nextBoards.has(p.sid))nextBoards.set(p.sid,[]);
    nextBoards.get(p.sid).push({tid,from:p,to:bestEnd.to,b:bestEnd.b});
   }
   const b=endMap.get(p.sid);
   if(b&&(!bestEnd||p.offset/60+walk(b.m)<bestEnd.to.offset/60+walk(bestEnd.b.m)))bestEnd={to:p,b};
  }
 }
 const transferGrid=spatialGrid(c,nextBoards.keys()),reachable=new Map(),waitCache=new Map();
 const wait=(tid,offset,at)=>{const k=tid+'|'+offset+'|'+at;if(!waitCache.has(k)){if(waitCache.size>=120000)waitCache.clear();waitCache.set(k,waitMinutes(c,tid,offset,at));}return waitCache.get(k);};
 function add(legs,a,b,transfers=[]){
  const walking=a.m+b.m+transfers.reduce((n,t)=>n+t.m,0),minutes=walk(a.m)+walk(b.m)+transfers.reduce((n,t)=>n+transferBuffer(t.m)+walk(t.m),0)+legs.reduce((sum,l)=>sum+ride(l.from,l.to)+l.wait,0);
  const key=legs.map(l=>lineKey(c,l.tid)).join('>'),variants=routes.get(key)||[];
  const candidate={legs,a,b,connections:transfers,walking,minutes,transfers:legs.length-1,key};
  const signature=legs.map(l=>l.from.sid+'>'+l.to.sid).join('|');
  const same=variants.findIndex(r=>r.signature===signature);candidate.signature=signature;
  if(same>=0){if(variants[same].minutes<=minutes)return;variants.splice(same,1);}
  variants.push(candidate);variants.sort((a,b)=>a.minutes-b.minutes||a.walking-b.walking);
  // Preserve a second boarding/alighting alternative before street routing.
  if(variants.length>2){const first=variants[0],other=variants.slice(1).sort((a,b)=>(a.minutes+a.walking/150)-(b.minutes+b.walking/150))[0];variants.splice(0,variants.length,first,other);}
  routes.set(key,variants);
 }
 function keepReachable(sid,label){
  const list=reachable.get(sid)||[],route=c.trips[label.tid][0];
  const old=list.findIndex(l=>c.trips[l.tid][0]===route&&l.from.sid===label.from.sid);
  if(old>=0){if(list[old].elapsed<=label.elapsed)return;list.splice(old,1);}
  list.push(label);list.sort((a,b)=>a.elapsed-b.elapsed||a.a.m-b.a.m);
  if(list.length>20)list.length=20;
  reachable.set(sid,list);
 }
 for(const tid of firstTrips){
  const calls=idx.get(tid);let boarded=null;
  for(const p of calls){
   if(boarded&&p.offset>boarded.from.departure){
    const l={tid,from:boarded.from,to:p,wait:boarded.wait};
    const elapsed=walk(boarded.a.m)+boarded.wait+ride(l.from,p);
    const b=endMap.get(p.sid);
    if(b)add([l],boarded.a,b);
    if(elapsed<=180)keepReachable(p.sid,{...l,a:boarded.a,elapsed});
   }
   const a=startMap.get(p.sid);if(!a)continue;
   const w=wait(tid,p.departure,now+walk(a.m)*60000);if(w===null)continue;
   const score=walk(a.m)+w-p.departure/60;
   if(!boarded||score<boarded.score)boarded={from:p,a,wait:w,score};
  }
 }
 for(const [sid,labels] of reachable){
  const adjacent=transferStops(transferGrid,c.stops[sid]);
  for(const {sid:boardId,m} of adjacent){
   const options=nextBoards.get(boardId);
   for(const first of labels){
    const at=now+(first.elapsed+transferBuffer(m)+walk(m))*60000;
    for(const second of options){
     if(c.trips[first.tid][0]===c.trips[second.tid][0])continue;
     const w=wait(second.tid,second.from.departure,at);if(w===null)continue;
     add([first,{...second,wait:w}],first.a,second.b,[{m,from:c.stops[sid],to:c.stops[boardId]}]);
    }
   }
  }
 }
 // Find middle services which can reach a final boarding stop, then scan them once.
 const finalConnections=new Map(),middleTrips=new Set(),arrivalBound=[...routes.values()].reduce((min,r)=>Math.min(min,r[0].minutes),180);
 const spatial=spatialGrid(c,reachable.keys());
 const finalNear=sid=>{if(!finalConnections.has(sid))finalConnections.set(sid,transferStops(transferGrid,c.stops[sid]));return finalConnections.get(sid);};
 for(const [tid,calls] of idx){
  // A line serving both endpoint areas can still be the optimal middle leg.
  // Only scan potential intermediate lines with a usable first and last connection.
  let possible=false;
  for(let i=0;i<calls.length-1;i++)if(transferStops(spatial,c.stops[calls[i].sid]).length){possible=true;break;}
  if(!possible)continue;
  for(let i=1;i<calls.length;i++)if(finalNear(calls[i].sid).length){middleTrips.add(tid);break;}
 }
 const firstNearCache=new Map();
 for(const tid of middleTrips){
  const calls=idx.get(tid),middleRoute=c.trips[tid][0];let boarded=[];
  for(const p of calls){
   for(const board of boarded)if(p.offset>board.from.departure){
    const middle={tid,from:board.from,to:p,wait:board.wait};
    const elapsed=board.elapsed+ride(middle.from,p);
    if(elapsed<arrivalBound+35){
     for(const {sid:boardId,m} of finalNear(p.sid)){
      const at=now+(elapsed+transferBuffer(m)+walk(m))*60000;
      for(const second of nextBoards.get(boardId)){
       const finalRoute=c.trips[second.tid][0];
       if(finalRoute===middleRoute||finalRoute===c.trips[board.first.tid][0])continue;
       const w=wait(second.tid,second.from.departure,at);if(w===null)continue;
       if(elapsed+transferBuffer(m)+walk(m)+w+ride(second.from,second.to)+walk(second.b.m)>arrivalBound+35)continue;
       add([board.first,middle,{...second,wait:w}],board.first.a,second.b,[board.transfer,{m,from:c.stops[p.sid],to:c.stops[boardId]}]);
      }
     }
    }
   }
   if(!firstNearCache.has(p.sid))firstNearCache.set(p.sid,transferStops(spatial,c.stops[p.sid]));
   for(const {sid,m} of firstNearCache.get(p.sid)){
    for(const first of reachable.get(sid)||[]){
     if(c.trips[first.tid][0]===middleRoute)continue;
     const pre=first.elapsed+transferBuffer(m)+walk(m);
     if(pre>arrivalBound+35)continue;
     const w=wait(tid,p.departure,now+pre*60000);if(w===null)continue;
     const elapsed=pre+w,score=elapsed-p.departure/60;
     const label={first,from:p,wait:w,elapsed,score,transfer:{m,from:c.stops[sid],to:c.stops[p.sid]}};
     const old=boarded.findIndex(b=>c.trips[b.first.tid][0]===c.trips[first.tid][0]);
     if(old>=0){if(boarded[old].score<=score)continue;boarded.splice(old,1);}
     boarded.push(label);boarded.sort((a,b)=>a.score-b.score);if(boarded.length>3)boarded.length=3;
    }
   }
  }
 }
 const rank=(a,b)=>a.minutes-b.minutes||a.transfers-b.transfers||a.walking-b.walking;
 const groups=[...routes.values()],primary=groups.map(g=>g[0]).sort(rank),all=groups.flat().sort(rank);
 const chosen=[],seen=new Set(),cap=Math.max(1,Math.min(24,limit));
 const take=r=>{if(r&&!seen.has(r)&&chosen.length<cap){chosen.push(r);seen.add(r);}};
 // Keep the scheduled leaders, then preserve direct/one-transfer alternatives
 // and different first boarding lines before spending the live-query budget.
 primary.slice(0,Math.min(10,Math.max(1,Math.ceil(cap/2)))).forEach(take);
 for(const transfers of [0,1,2])take(primary.find(r=>r.transfers===transfers));
 const firstKeys=new Set(chosen.map(r=>lineKey(c,r.legs[0].tid)));
 for(const r of primary){
  if(chosen.length>=Math.ceil(cap*0.75))break;
  const k=lineKey(c,r.legs[0].tid);if(firstKeys.has(k))continue;
  take(r);firstKeys.add(k);
 }
 // Reserve some room for a different stop on the same line combination.
 const boardingKeys=new Set(chosen.map(r=>lineKey(c,r.legs[0].tid)+'|'+r.legs[0].from.sid));
 for(const r of all){
  if(chosen.length>=Math.ceil(cap*0.875))break;
  const k=lineKey(c,r.legs[0].tid)+'|'+r.legs[0].from.sid;
  if(boardingKeys.has(k))continue;
  take(r);boardingKeys.add(k);
 }
 primary.forEach(take);
 all.forEach(take);
 const sorted=chosen.sort(rank);
 return sorted.map(r=>{
  const legs=r.legs.map(l=>{
   const t=c.trips[l.tid],line=c.lines[t[0]],stops=idx.get(l.tid).filter(p=>p.sequence>=l.from.sequence&&p.sequence<=l.to.sequence).map(p=>c.stops[p.sid]);
   const {points,approximate}=legGeometry(c.shapes?.[t[3]],stops);
   return {tripId:l.tid,departureOffset:l.from.departure,line:line.code,direction:t[2],source:line.source||'SPTrans',agency:line.agency,name:line.name,color:line.color,destination:t[1],from:c.stops[l.from.sid],to:c.stops[l.to.sid],minutes:ride(l.from,l.to),wait:l.wait,stops,points,approximate};
  });
  const connections=r.connections.map(t=>({from:t.from,to:t.to,meters:Math.round(t.m),minutes:walk(t.m),buffer:transferBuffer(t.m)}));
  return {legs,origin,dest,minutes:r.minutes,transfers:r.transfers,walking:Math.round(r.walking),walkStart:Math.round(r.a.m),walkEnd:Math.round(r.b.m),walkStartMinutes:walk(r.a.m),walkEndMinutes:walk(r.b.m),connections,transfer:connections[0]||null};
 });
}
