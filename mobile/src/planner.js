import {distance} from './catalog.js';
import {legGeometry} from './journey-geometry.js';
import {compareRecommended,compareFastest,destinationAlternatives} from './journey-ranking.js';

const WALK_SPEED=75, MAX_WALK=1500, MAX_TRANSFER_WALK=650;
const transferBuffer=m=>m<15?1:m<=200?2:3;
const transferMeters=r=>(r.connections||[]).reduce((n,t)=>n+(t.m??t.meters??0),0);
const shortTransfer=(a,b)=>transferMeters(a)-transferMeters(b)||compareRecommended(a,b);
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
export function waitSeconds(c,tid,offset,at){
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
 return Number.isFinite(best)&&best<=90?Math.max(0,best*60):null;
}
export function waitMinutes(c,tid,offset,at){const seconds=waitSeconds(c,tid,offset,at);return seconds===null?null:Math.ceil(seconds/60);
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
 return out.sort((a,b)=>a.m-b.m);
}
export function planTrips(c,origin,dest,now=Date.now(),{limit=8,oneTransferOnly=false,preserveLines=false}={}){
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
  if(variants.length>3){const first=variants[0],other=[...variants].sort(compareRecommended)[0],shortest=[...variants].sort(shortTransfer)[0];variants.splice(0,variants.length,...new Set([first,other,shortest]));}
  routes.set(key,variants);
 }
 function keepReachable(sid,label){
  const list=reachable.get(sid)||[],route=c.trips[label.tid][0];
  const old=list.findIndex(l=>(preserveLines?lineKey(c,l.tid)===lineKey(c,label.tid):c.trips[l.tid][0]===route)&&l.from.sid===label.from.sid);
  if(old>=0){if(list[old].elapsed<=label.elapsed)return;list.splice(old,1);}
  list.push(label);list.sort((a,b)=>a.elapsed-b.elapsed||a.a.m-b.a.m);
  if(preserveLines){
   const counts=new Map();
   reachable.set(sid,list.filter(l=>{const key=lineKey(c,l.tid),n=counts.get(key)||0;counts.set(key,n+1);return n<2;}));
  }else{if(list.length>20)list.length=20;reachable.set(sid,list);}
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
 if(oneTransferOnly)return finalizeCandidates(c,origin,dest,idx,routes,limit,compareRecommended);
 if(preserveLines)for(const [sid,labels] of reachable)reachable.set(sid,labels.slice(0,24));
 const finalConnections=new Map(),middleTrips=new Set(),arrivalBound=[...routes.values()].reduce((min,r)=>Math.min(min,r[0].minutes),180);
 const spatial=spatialGrid(c,reachable.keys());
 const finalNear=sid=>{if(!finalConnections.has(sid))finalConnections.set(sid,transferStops(transferGrid,c.stops[sid]));return finalConnections.get(sid);};
 for(const [tid,calls] of idx){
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
 return finalizeCandidates(c,origin,dest,idx,routes,limit,preserveLines?compareRecommended:compareFastest);
}
function finalizeCandidates(c,origin,dest,idx,routes,limit,rank=compareFastest){
 const groups=[...routes.values()],primary=groups.map(g=>g[0]).sort(rank),all=groups.flat().sort(rank);
 const chosen=[],seen=new Set(),cap=Math.max(1,Math.min(36,limit));
 const take=r=>{if(r&&!seen.has(r)&&chosen.length<cap){chosen.push(r);seen.add(r);}};
 primary.slice(0,Math.min(10,Math.max(1,Math.ceil(cap/2)))).forEach(take);
 for(const transfers of [0,1,2])take(primary.find(r=>r.transfers===transfers));
 destinationAlternatives(all,r=>c.trips[r.legs.at(-1).tid][0],r=>r.b.m).slice(0,Math.floor(cap/3)).forEach(take);
 const firstKeys=new Set(chosen.map(r=>lineKey(c,r.legs[0].tid)));
 for(const r of primary){
  if(chosen.length>=Math.ceil(cap*0.75))break;
  const k=lineKey(c,r.legs[0].tid);if(firstKeys.has(k))continue;
  take(r);firstKeys.add(k);
 }
 const boardingKeys=new Set(chosen.map(r=>lineKey(c,r.legs[0].tid)+'|'+r.legs[0].from.sid));
 for(const r of all){
  if(chosen.length>=Math.ceil(cap*0.875))break;
  const k=lineKey(c,r.legs[0].tid)+'|'+r.legs[0].from.sid;
  if(boardingKeys.has(k))continue;
  take(r);boardingKeys.add(k);
 }
 for(const r of [...chosen]){if(r.transfers)take([...(routes.get(r.key)||[])].sort(shortTransfer)[0]);}
 primary.forEach(take);
 all.forEach(take);
 const sorted=chosen.sort(rank);
 return sorted.map(r=>{
  const legs=r.legs.map(l=>{
   const t=c.trips[l.tid],line=c.lines[t[0]],calls=idx.get(l.tid).filter(p=>p.sequence>=l.from.sequence&&p.sequence<=l.to.sequence),stops=calls.map(p=>c.stops[p.sid]);
   const stopMinutes=calls.map((p,i)=>i===0?0:Math.max(0,(p.offset-l.from.departure)/60));
   const {points,approximate}=legGeometry(c.shapes?.[t[3]],stops);
   return {tripId:l.tid,catalogLineId:t[0],...(line.source==='ARTESP'?{regionalVerified:Object.values(c.lines).filter(x=>x.source==='ARTESP'&&String(x.code).trim()===String(line.code).trim()).length===1}:{}),departureOffset:l.from.departure,line:line.code,direction:t[2],source:line.source||'SPTrans',agency:line.agency,name:line.name,color:line.color,destination:t[1],from:c.stops[l.from.sid],to:c.stops[l.to.sid],minutes:l.minutes??ride(l.from,l.to),wait:l.wait,stops,stopMinutes,points,approximate};
  });
  const connections=r.connections.map(t=>({from:t.from,to:t.to,meters:Math.round(t.m),minutes:walk(t.m),buffer:transferBuffer(t.m)}));
  return {legs,origin,dest,minutes:r.minutes,transfers:r.transfers,walking:Math.round(r.walking),walkStart:Math.round(r.a.m),walkEnd:Math.round(r.b.m),walkStartMinutes:walk(r.a.m),walkEndMinutes:walk(r.b.m),connections,transfer:connections[0]||null};
 });
}

const roundIndexes=new WeakMap();
function roundIndex(c){
 if(roundIndexes.has(c))return roundIndexes.get(c);
 const value={idx:indexCatalog(c),grid:spatialGrid(c,Object.keys(c.byStop).filter(id=>c.stops[id]&&c.byStop[id].length))};
 roundIndexes.set(c,value);return value;
}
export function roundPlanTrips(c,origin,dest,now=Date.now(),{limit=24,maxOperations=1200000}={}){
 if(![origin.lat,origin.lon,dest.lat,dest.lon,now].every(Number.isFinite))throw Error('Coordenadas ou horário inválidos');
 const {idx,grid}=roundIndex(c),starts=nearby(c,origin),ends=nearby(c,dest);
 const endMap=new Map(ends.map(x=>[x.s.id,x])),groups=new Map(),nearCache=new Map(),waitCache=new Map();
 let operations=0,truncated=false,best=180;
 const tick=()=>{if(++operations>maxOperations){truncated=true;return false;}return true;};
 const bound=()=>Math.min(180,best+45),routeKey=l=>lineKey(c,l.tid);
 const lastTrips=new Set(ends.flatMap(b=>(c.byStop[b.s.id]||[]).map(x=>x[0])));
 const lastBoardIds=new Set();
 for(const tid of lastTrips){let canEnd=false;const calls=idx.get(tid)||[];
  for(let i=calls.length-1;i>=0;i--){const p=calls[i];if(canEnd)lastBoardIds.add(p.sid);if(endMap.has(p.sid))canEnd=true;}
 }
 const lastGrid=spatialGrid(c,lastBoardIds);
 function adjacent(sid,last){
  const k=(last?'last:':'all:')+sid;
  if(!nearCache.has(k))nearCache.set(k,transferStops(last?lastGrid:grid,c.stops[sid]));
  return nearCache.get(k);
 }
 function keep(map,sid,label){
  const list=map.get(sid)||[],key=label.key;
  if(list.some(x=>x.key===key&&x.elapsed<=label.elapsed&&x.walking<=label.walking))return;
  let kept=list.filter(x=>x.key!==key||!(label.elapsed<=x.elapsed&&label.walking<=x.walking));
  kept.push(label);kept.sort((a,b)=>a.elapsed-b.elapsed||a.walking-b.walking);
  const counts=new Map();
  kept=kept.filter(x=>{const n=counts.get(x.key)||0;counts.set(x.key,n+1);return n<2;}).slice(0,8);
  map.set(sid,kept);
 }
 function record(label,b){
  const minutes=label.elapsed+walk(b.m);if(minutes>180)return;
  const key=label.legs.map(routeKey).join('>'),signature=label.legs.map(l=>l.from.sid+'>'+l.to.sid).join('|');
  const r={legs:label.legs,a:label.a,b,connections:label.connections,walking:label.walking+b.m,minutes,transfers:label.legs.length-1,key,signature};
  let list=groups.get(key)||[];
  if(list.some(x=>x.signature===signature&&x.minutes<=minutes))return;
  list=list.filter(x=>x.signature!==signature);list.push(r);list.sort((a,b)=>a.minutes-b.minutes||a.walking-b.walking);
  if(list.length>3){const fastest=list[0],other=[...list].sort(compareRecommended)[0],shortest=[...list].sort(shortTransfer)[0];list=[...new Set([fastest,other,shortest])];}
  groups.set(key,list);best=Math.min(best,minutes);
 }
 let ready=new Map();
 for(const a of starts)if(c.byStop[a.s.id]?.length)keep(ready,a.s.id,{key:'origin:'+a.s.id,a,legs:[],connections:[],elapsed:walk(a.m),walking:a.m});
 for(let round=1;round<=3&&!truncated&&ready.size;round++){
  const active=new Set(),arrived=new Map();
  for(const sid of ready.keys())for(const [tid] of c.byStop[sid]||[])if(idx.has(tid)&&(round!==3||lastTrips.has(tid)))active.add(tid);
  const ordered=[...active].sort((a,b)=>Number(lastTrips.has(b))-Number(lastTrips.has(a)));
  outer:for(const tid of ordered){
   const route=c.trips[tid][0],calls=idx.get(tid);let boards=[];
   for(const p of calls){
    if(!tick())break outer;
    for(const b of boards){
     if(!tick())break outer;
     const minutes=(p.offset-b.from.departure)/60;if(minutes<=0||p.sequence<=b.from.sequence)continue;
     const elapsed=b.elapsed+minutes;if(elapsed>bound())continue;
     const leg={tid,from:b.from,to:p,wait:b.wait,minutes};
     const label={key:b.base.key+'>'+routeKey(leg)+'@'+b.from.sid,a:b.base.a,legs:[...b.base.legs,leg],connections:b.base.connections,elapsed,walking:b.base.walking};
     if(endMap.has(p.sid))record(label,endMap.get(p.sid));
     if(round<3)keep(arrived,p.sid,label);
    }
    for(const label of ready.get(p.sid)||[]){
     if(!tick())break outer;
     if(label.legs.some(l=>c.trips[l.tid][0]===route))continue;
     const at=now+Math.round(label.elapsed*60000),k=tid+'|'+p.departure+'|'+at;
     let seconds=waitCache.get(k);
     if(seconds===undefined){seconds=waitSeconds(c,tid,p.departure,at);if(waitCache.size>=100000)waitCache.clear();waitCache.set(k,seconds);}
     if(seconds===null)continue;
     const wait=seconds/60,elapsed=label.elapsed+wait;
     if(elapsed>bound())continue;
     const candidate={base:label,from:p,wait,elapsed,score:elapsed-p.departure/60};
     const same=boards.findIndex(x=>x.base.key===label.key&&x.from.sid===p.sid);
     if(same>=0){if(boards[same].score<=candidate.score&&boards[same].base.walking<=label.walking)continue;boards.splice(same,1);}
     boards.push(candidate);boards.sort((a,b)=>a.score-b.score||a.base.walking-b.base.walking);
     if(boards.length>8)boards.length=8;
    }
   }
  }
  if(round===3||truncated)break;
  ready=new Map();
  transfer:for(const [sid,labels] of arrived){
   for(const {sid:boardId,m} of adjacent(sid,round===2)){
    for(const label of labels){
     if(!tick())break transfer;
     const elapsed=label.elapsed+walk(m)+transferBuffer(m);if(elapsed>bound())continue;
     keep(ready,boardId,{...label,elapsed,walking:label.walking+m,connections:[...label.connections,{m,from:c.stops[sid],to:c.stops[boardId]}]});
    }
   }
  }
 }
 return {plans:finalizeCandidates(c,origin,dest,idx,groups,limit),truncated,operations};
}
export function directPlanTrips(c,origin,dest,now=Date.now(),{limit=24}={}){
 const idx=indexCatalog(c),starts=nearby(c,origin),ends=nearby(c,dest);
 const startMap=new Map(starts.map(a=>[a.s.id,a])),endMap=new Map(ends.map(b=>[b.s.id,b]));
 const lastTrips=new Set(ends.flatMap(b=>(c.byStop[b.s.id]||[]).map(x=>x[0])));
 const trips=new Set(starts.flatMap(a=>(c.byStop[a.s.id]||[]).map(x=>x[0])).filter(tid=>lastTrips.has(tid)&&idx.has(tid)));
 const groups=new Map();
 for(const tid of trips){
  const calls=idx.get(tid),key=lineKey(c,tid);
  const destinations=calls.filter(p=>endMap.has(p.sid));
  for(const from of calls){
   const a=startMap.get(from.sid);if(!a)continue;
   const seconds=waitSeconds(c,tid,from.departure,now+walk(a.m)*60000);
   if(seconds===null)continue;
   for(const to of destinations){
    if(to.sequence<=from.sequence||to.offset<=from.departure)continue;
    const b=endMap.get(to.sid),minutes=(to.offset-from.departure)/60,wait=seconds/60;
    const candidate={legs:[{tid,from,to,minutes,wait}],a,b,connections:[],walking:a.m+b.m,minutes:walk(a.m)+wait+minutes+walk(b.m),transfers:0,key,signature:from.sid+'>'+to.sid};
    if(candidate.minutes>180)continue;
    const variants=groups.get(key)||[];
    const same=variants.find(x=>x.signature===candidate.signature);
    if(same&&compareRecommended(same,candidate)<=0)continue;
    const list=variants.filter(x=>x.signature!==candidate.signature);list.push(candidate);
    list.sort(compareRecommended);
    const best=list[0],fastest=[...list].sort(compareFastest)[0];
    const shortest=[...list].sort((x,y)=>x.walking-y.walking||compareFastest(x,y))[0];
    groups.set(key,[...new Set([best,fastest,shortest])]);
   }
  }
 }
 return finalizeCandidates(c,origin,dest,idx,groups,limit,compareRecommended);
}
// Recover a close transfer even if an earlier search discarded its stop pair.
export function closeTransferVariant(c,p,now){
 if(p.legs.length!==2||!p.connections?.length)return null;
 const [a,b]=p.legs,idx=indexCatalog(c),left=idx.get(a.tripId),right=idx.get(b.tripId);
 if(!left||!right)return null;
 const start=left.find(x=>x.sid===a.from.id&&x.departure===a.departureOffset),end=[...right].reverse().find(x=>x.sid===b.to.id);
 if(!start||!end)return null;
 const ready=now+walk(p.walkStart)*60000,firstWait=waitSeconds(c,a.tripId,start.departure,ready);
 if(firstWait===null)return null;
 const original=distance(a.to,b.from);if(original<60)return null;
 const eligible=right.filter(on=>on.sequence<end.sequence&&end.offset>on.departure),grid=spatialGrid(c,eligible.map(on=>on.sid)),byId=new Map();
 for(const on of eligible){if(!byId.has(on.sid))byId.set(on.sid,[]);byId.get(on.sid).push(on);}
 let best=null;
 for(const off of left){
  if(off.sequence<=start.sequence||off.offset<=start.departure)continue;
  for(const near of transferStops(grid,c.stops[off.sid])){
   const m=near.m;if(m>Math.min(150,original-20))break;
   for(const on of byId.get(near.sid)||[]){
    const firstMinutes=(off.offset-start.departure)/60,secondMinutes=(end.offset-on.departure)/60;
    const at=ready+(firstWait/60+firstMinutes+walk(m)+transferBuffer(m))*60000;
    const w=waitSeconds(c,b.tripId,on.departure,Math.round(at));if(w===null)continue;
    const minutes=(at-now)/60000+w/60+secondMinutes+walk(p.walkEnd),cost=minutes+m/20;
    if(minutes>Math.min(180,p.minutes+25)||best&&best.cost<=cost)continue;
    best={m,off,on,minutes,w,firstMinutes,secondMinutes,cost};
   }
  }
 }
 if(!best)return null;const v=best;
 const legs=[{tid:a.tripId,from:start,to:v.off,wait:firstWait/60,minutes:v.firstMinutes},{tid:b.tripId,from:v.on,to:end,wait:v.w/60,minutes:v.secondMinutes}];
 const key=legs.map(l=>lineKey(c,l.tid)).join('>');
 const r={legs,a:{s:p.origin,m:p.walkStart},b:{s:p.dest,m:p.walkEnd},connections:[{from:c.stops[v.off.sid],to:c.stops[v.on.sid],m:v.m}],walking:p.walkStart+p.walkEnd+v.m,minutes:v.minutes,transfers:1,key};
 return finalizeCandidates(c,p.origin,p.dest,idx,new Map([[key,[r]]]),1)[0]||null;
}
export function planTripsHybrid(c,origin,dest,now=Date.now(),options={}){
 const limit=Math.max(1,Math.min(36,options.limit??8));
 const direct=directPlanTrips(c,origin,dest,now,{limit});
 let round;try{round=roundPlanTrips(c,origin,dest,now,{...options,limit});}catch{round={plans:[],truncated:true};}
 const legacy=planTrips(c,origin,dest,now,{limit,preserveLines:true,oneTransferOnly:!(round.truncated||round.plans.length<Math.min(4,limit))});
 const key=p=>p.legs.map(l=>[l.tripId,l.from.id,l.to.id].join('|')).join('>');
 const merged=new Map();
 for(const p of [...direct,...round.plans,...legacy]){const k=key(p);if(!merged.has(k)||compareFastest(p,merged.get(k))<0)merged.set(k,p);}
 const initial=[...merged.values()].sort(compareRecommended),attempted=new Set();
 for(const p of initial){if(p.transfers!==1)continue;const id=p.legs.map(l=>l.tripId+'|'+l.from.id+'|'+l.to.id).join('>');if(attempted.has(id))continue;if(attempted.size>=36)break;attempted.add(id);const short=closeTransferVariant(c,p,now);if(short&&!merged.has(key(short)))merged.set(key(short),short);}
 const all=[...merged.values()].sort(compareRecommended),out=[],seen=new Set();
 const take=p=>{if(p&&out.length<limit&&!seen.has(p)){out.push(p);seen.add(p);}};
 take(all[0]);
 take(all.find(p=>p.transfers===0));
 take([...all].sort(compareFastest)[0]);
 take([...all].sort((a,b)=>a.walking-b.walking||compareRecommended(a,b))[0]);
 for(const n of [1,2])take(all.find(p=>p.transfers===n));
 destinationAlternatives(all,p=>[p.legs.at(-1).source,p.legs.at(-1).line].join('|'),p=>p.walkEnd).slice(0,Math.floor(limit/3)).forEach(take);
 const first=new Set(out.map(p=>p.legs[0].line+'|'+p.legs[0].direction+'|'+p.legs[0].source));
 for(const p of all){if(out.length>=Math.ceil(limit*.75))break;const k=p.legs[0].line+'|'+p.legs[0].direction+'|'+p.legs[0].source;if(!first.has(k)){take(p);first.add(k);}}
 const pairs=new Set(out.map(p=>p.legs.map(l=>[l.source,l.line,l.direction].join('|')).join('>')));
 for(const p of all){if(out.length>=limit)break;const k=p.legs.map(l=>[l.source,l.line,l.direction].join('|')).join('>');if(!pairs.has(k)){take(p);pairs.add(k);}}
 for(const p of [...out]){if(!p.transfers)continue;const variant=all.filter(q=>q.legs.map(l=>[l.source,l.line,l.direction].join('|')).join('>')===p.legs.map(l=>[l.source,l.line,l.direction].join('|')).join('>')).sort(shortTransfer)[0];take(variant);}
 all.forEach(take);return out.sort(compareRecommended);
}
