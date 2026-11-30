import {distance} from './catalog.js';
import {legGeometry} from './journey-geometry.js';

const WALK_SPEED=75, MAX_WALK=1200, MAX_STOPS=12;
const walk=m=>Math.ceil(m/WALK_SPEED);
function nearby(c,p){
 return Object.values(c.stops).map(s=>({s,m:distance(p,s)})).filter(x=>x.m<=MAX_WALK).sort((a,b)=>a.m-b.m).slice(0,MAX_STOPS);
}
function tripIndex(c){
 const index=new Map();
 for(const [sid,calls] of Object.entries(c.byStop))for(const [tid,offset,sequence] of calls){
  if(!c.trips[tid]||!Number.isFinite(offset))continue;
  if(!index.has(tid))index.set(tid,[]);
  index.get(tid).push({sid,offset,sequence:sequence??offset});
 }
 for(const list of index.values())list.sort((a,b)=>a.sequence-b.sequence);
 return index;
}
function clock(now){
 const d=new Date(now-10800000),day=d.toISOString().slice(0,10);
 return Date.parse(day+'T00:00:00-03:00');
}
function waitMinutes(c,tid,offset,at){
 const t=c.trips[tid],service=c.services[t[4]];
 if(!service)return null;
 let best=Infinity;
 for(const day of [-1,0,1]){
  const base=clock(at)+day*86400000,d=new Date(base-10800000),key=d.toISOString().slice(0,10).replaceAll('-','');
  if(key<service[0]||key>service[1]||!service[(d.getUTCDay()+6)%7+2])continue;
  for(const [s,e,h] of c.frequencies[tid]||[]){
   if(h<=0||e<=s)continue;
   const first=base+(s+offset)*1000,end=base+(e+offset)*1000;
   if(at>=end)continue;
   const expected=Math.max(first,at)+h*500;
   if(expected<end)best=Math.min(best,(expected-at)/60000);
  }
 }
 return Number.isFinite(best)&&best<=90?Math.ceil(best):null;
}
export function planTrips(c,origin,dest,now=Date.now()){
 if(![origin.lat,origin.lon,dest.lat,dest.lon].every(Number.isFinite))throw Error('Coordenadas inválidas');
 const starts=nearby(c,origin),ends=nearby(c,dest),idx=tripIndex(c),routes=new Map();
 const makeLeg=(tid,from,to,wait)=>{const t=c.trips[tid],l=c.lines[t[0]],calls=idx.get(tid);
  return {shapeId:t[3],line:l.code,name:l.name,color:l.color,destination:t[1],from:c.stops[from.sid],to:c.stops[to.sid],minutes:Math.ceil((to.offset-from.offset)/60),wait,stops:calls.filter(x=>x.sequence>=from.sequence&&x.sequence<=to.sequence).map(x=>c.stops[x.sid]).filter(Boolean)};
 };
 function add(legs,a,b){
  const walking=a.m+b.m,transfer=legs.length===2?4:0,minutes=walk(a.m)+walk(b.m)+transfer+legs.reduce((sum,l)=>sum+l.minutes+l.wait,0);
  const route={legs,origin,dest,walking:Math.round(walking),minutes,transfers:legs.length-1,walkStart:Math.round(a.m),walkEnd:Math.round(b.m),walkStartMinutes:walk(a.m),walkEndMinutes:walk(b.m)};
  const key=legs.map(l=>l.line+'|'+l.destination).join('>'),old=routes.get(key);
  if(!old||route.minutes<old.minutes||(route.minutes===old.minutes&&route.walking<old.walking))routes.set(key,route);
 }
 const endings=new Map();
 for(const b of ends)for(const [tid,offset,seq] of c.byStop[b.s.id]||[]){
  if(!endings.has(tid))endings.set(tid,[]);
  endings.get(tid).push({sid:b.s.id,offset,sequence:seq??offset,b});
 }
 for(const a of starts)for(const [tid,offset,seq] of c.byStop[a.s.id]||[]){
  const t=c.trips[tid];if(!t)continue;
  const from={sid:a.s.id,offset,sequence:seq??offset},w=waitMinutes(c,tid,offset,now+walk(a.m)*60000);
  if(w===null)continue;
  for(const end of endings.get(tid)||[])if(end.sequence>from.sequence&&end.offset>offset)add([makeLeg(tid,from,end,w)],a,end.b);
  for(const mid of idx.get(tid)||[]){
   if(mid.sequence<=from.sequence||mid.offset<=offset||mid.offset-offset>7200)continue;
   const at=now+(walk(a.m)+w+Math.ceil((mid.offset-offset)/60)+4)*60000;
   for(const [second,off,sq] of c.byStop[mid.sid]||[]){
    if(second===tid||!endings.has(second)||c.trips[second]?.[0]===t[0])continue;
    const board={sid:mid.sid,offset:off,sequence:sq??off};
    const w2=waitMinutes(c,second,off,at);if(w2===null)continue;
    for(const end of endings.get(second))if(end.sequence>board.sequence&&end.offset>off)add([makeLeg(tid,from,mid,w),makeLeg(second,board,end,w2)],a,end.b);
   }
  }
 }
 const sorted=[...routes.values()].sort((a,b)=>(a.minutes+a.transfers*3)-(b.minutes+b.transfers*3)||a.walking-b.walking);
 const seen=new Set(),out=[];
 for(const r of sorted){const key=r.legs.map(l=>l.line+'|'+l.destination).join('>');if(seen.has(key))continue;seen.add(key);out.push(r);if(out.length===3)break;}
 for(const r of out)for(const leg of r.legs){const {points,approximate}=legGeometry(c.shapes?.[leg.shapeId],leg.stops);leg.points=points;leg.approximate=approximate;delete leg.shapeId;}
 return out;
}
