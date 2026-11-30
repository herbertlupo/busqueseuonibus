import {waitMinutes} from './planner.js';
import {walkingSegments,walkTotal} from './journey-navigation.js';
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const day=ms=>new Date(ms-10800000).toISOString().slice(0,10);
function localTime(value,anchor){
 if(!/^\d{2}:\d{2}$/.test(value||''))return null;
 const [h,m]=value.split(':').map(Number);if(h>23||m>59)return null;
 const base=Date.parse(day(anchor)+'T00:00:00-03:00'),t=base+(h*60+m)*60000;
 return [t-86400000,t,t+86400000].sort((a,b)=>Math.abs(a-anchor)-Math.abs(b-anchor))[0];
}
export function liveBoarding(data,leg,ready,now){
 if(leg.source!=='SPTrans'||data?.status!=='ONLINE')return null;
 const ref=localTime(data.reference,now);
 if(ref===null||ref>now+60000||now-ref>180000||ready-now>45*60000)return null;
 const candidates=[];
 for(const row of data.arrivals||[]){
  if(norm(row.code)!==norm(leg.line)||!norm(leg.destination)||norm(row.destination)!==norm(leg.destination))continue;
  const captured=Date.parse(row.capturedAt),t=localTime(row.time,ref);
  if(!Number.isFinite(captured)||captured>now+15000||now-captured>180000||t===null||t<ready||t>now+60*60000)continue;
  candidates.push(t);
 }
 return candidates.length?Math.ceil((Math.min(...candidates)-ready)/60000):null;
}
export function retimePlan(c,p,now,live=null){
 const segments=walkingSegments(p),walks=segments.map(s=>({...s,...p.walkRoutes?.[s.id]})),first=walks[0],last=walks.at(-1);
 let elapsed=first.minutes,legs=[],connections=[];
 for(let i=0;i<p.legs.length;i++){
  const l=p.legs[i];
  if(i){const s=walks[i],tr=p.connections?.[i-1]||(i===1?p.transfer:null);if(!tr||!s)return null;
   const buffer=tr.buffer??4;connections.push({...tr,meters:s.meters,minutes:s.minutes,buffer});elapsed+=s.minutes+buffer;}
  const ready=now+elapsed*60000;
  if(!l.tripId||!c.trips[l.tripId]||!Number.isFinite(l.departureOffset))return null;
  const prediction=Array.isArray(live)?live[i]:i===0?live:null;
  let wait=liveBoarding(prediction,l,ready,now),waitSource=wait!==null?'live':'schedule';
  if(wait===null)wait=waitMinutes(c,l.tripId,l.departureOffset,ready);
  if(wait===null)return null;
  legs.push({...l,wait,waitSource,boardAt:ready+wait*60000,alightAt:ready+(wait+l.minutes)*60000});elapsed+=wait+l.minutes;
 }
 return {...p,legs,connections,transfer:connections[0]||null,walkStart:first.meters,walkStartMinutes:first.minutes,walkEnd:last.meters,walkEndMinutes:last.minutes,walking:walkTotal(p),minutes:elapsed+last.minutes,refined:true,liveFirst:legs[0].waitSource==='live'};
}
async function bounded(p,ms){let timer;try{return await Promise.race([p,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms);})]);}finally{clearTimeout(timer);}}
export async function refinePlans(c,plans,now,{walkingRouter,key,arrivals,isCurrent=()=>true}){
 const predictions=new Map(),out=[];
 function live(l){if(l.source!=='SPTrans'||!l.from?.id||!arrivals)return Promise.resolve(null);
  if(!predictions.has(l.from.id)){if(predictions.size>=24)return Promise.resolve(null);predictions.set(l.from.id,bounded(Promise.resolve().then(()=>arrivals(l.from.id)).catch(()=>null),8000));}
  return predictions.get(l.from.id);}
 // Up to 18 diverse candidates; share walking and arrival requests in bounded batches.
 for(let i=0;i<Math.min(plans.length,18)&&isCurrent();i+=6){
  const batch=plans.slice(i,Math.min(i+6,18));
  const values=await Promise.all(batch.map(async p=>{
   try{const [walkRoutes,data]=await Promise.all([walkingRouter(p,key),live(p.legs[0])]);
    return retimePlan(c,{...p,walkRoutes},now,data);
   }catch{return null;}
  }));out.push(...values.filter(Boolean));
 }
 const best=distinctOptions(out,8);
 if(!isCurrent())return best;
 // Only look ahead at a connection whose boarding is within the supported live horizon.
 return distinctOptions(await Promise.all(best.map(async p=>{
  const data=await Promise.all(p.legs.map((l,i)=>i===0||l.boardAt-now<=45*60000?live(l):null));
  return retimePlan(c,p,now,data)||p;
 })),8);
}

export function distinctOptions(plans,limit=8){
 const sorted=[...plans].sort((a,b)=>a.minutes-b.minutes||a.transfers-b.transfers||a.walking-b.walking),seen=new Set(),out=[];
 for(const p of sorted){const key=p.legs.map(l=>[l.source,l.line,l.direction,l.destination].join('|')).join('>');if(seen.has(key))continue;seen.add(key);out.push(p);if(out.length===limit)break;}return out;
}
