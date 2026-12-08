import {waitSeconds} from './planner.js';
import {compareRecommended,compareFastest,destinationAlternatives} from './journey-ranking.js';
import {walkingSegments,walkTotal} from './journey-navigation.js';
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim().split(/\s+/).map(w=>({TERM:'TERMINAL',JD:'JARDIM',VL:'VILA',PQ:'PARQUE',EST:'ESTACAO',PCA:'PRACA',PR:'PRACA'}[w]||w)).join(' ');
const day=ms=>new Date(ms-10800000).toISOString().slice(0,10);
function localTime(value,anchor){
 if(!/^\d{2}:\d{2}$/.test(value||''))return null;
 const [h,m]=value.split(':').map(Number);if(h>23||m>59)return null;
 const base=Date.parse(day(anchor)+'T00:00:00-03:00'),t=base+(h*60+m)*60000;
 return [t-86400000,t,t+86400000].sort((a,b)=>Math.abs(a-anchor)-Math.abs(b-anchor))[0];
}
export function liveBoarding(data,leg,ready,now){
 if(data?.status!=='ONLINE')return null;
 if(leg.source==='ARTESP'){
  if(ready-now>45*60000)return null;
  const rows=(data.arrivals||[]).filter(r=>r.source==='ARTESP'&&r.estimated===true&&!r.scheduled&&!r.stale&&!r.held&&norm(r.code)===norm(leg.line)&&norm(r.destination)===norm(leg.destination)&&String(r.gtfsDirection)===String(leg.direction)&&(!leg.catalogLineId||r.catalogLineId===leg.catalogLineId));
  const times=rows.filter(r=>{const stamp=Date.parse(r.capturedAt);return Number.isFinite(stamp)&&stamp<=now+15000&&now-stamp<=90000;}).map(r=>Date.parse(r.etaAt)).filter(t=>Number.isFinite(t)&&t>=ready&&t<=now+3600000);
  return times.length?Math.ceil((Math.min(...times)-ready)/60000):null;
 }
 if(leg.source!=='SPTrans')return null;
 const ref=localTime(data.reference,now);
 if(ref===null||ref>now+60000||now-ref>180000||ready-now>45*60000)return null;
 const candidates=[];
 for(const row of data.arrivals||[]){
  if(row.stale||row.estimated||norm(row.code)!==norm(leg.line)||!norm(leg.destination)||norm(row.destination)!==norm(leg.destination))continue;
  const rowRef=localTime(row.reference,now)??ref;const captured=Date.parse(row.capturedAt),t=localTime(row.time,rowRef);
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
  if(wait===null){const seconds=waitSeconds(c,l.tripId,l.departureOffset,Math.round(ready));wait=seconds===null?null:seconds/60;}
  if(wait===null)return null;
  legs.push({...l,wait,waitSource,boardAt:ready+wait*60000,alightAt:ready+(wait+l.minutes)*60000});elapsed+=wait+l.minutes;
 }
 return {...p,legs,connections,transfer:connections[0]||null,walkStart:first.meters,walkStartMinutes:first.minutes,walkEnd:last.meters,walkEndMinutes:last.minutes,walking:walkTotal(p),minutes:elapsed+last.minutes,refined:true,liveFirst:legs[0].waitSource==='live'};
}
async function bounded(p,ms){let timer;try{return await Promise.race([p,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms);})]);}finally{clearTimeout(timer);}}
export async function refinePlans(c,plans,now,{walkingRouter,key,arrivals,isCurrent=()=>true}){
 const predictions=new Map(),out=[];
 function live(l){if(!['SPTrans','ARTESP'].includes(l.source)||!l.from?.id||!arrivals)return Promise.resolve(null);
  if(!predictions.has(l.from.id)){if(predictions.size>=40)return Promise.resolve(null);predictions.set(l.from.id,bounded(Promise.resolve().then(()=>arrivals(l.from.id)).catch(()=>null),8000));}
  return predictions.get(l.from.id);}
 for(let i=0;i<Math.min(plans.length,36)&&isCurrent();i+=6){
  const batch=plans.slice(i,Math.min(i+6,36));
  const values=await Promise.all(batch.map(async p=>{
   try{const [walkRoutes,data]=await Promise.all([walkingRouter(p,key),live(p.legs[0])]);
    return retimePlan(c,{...p,walkRoutes},now,data);
   }catch{return null;}
  }));out.push(...values.filter(Boolean));
 }
 if(!isCurrent())return distinctOptions(out,12);
 const reranked=[],ordered=[...out].sort(compareRecommended);
 for(let i=0;i<ordered.length&&isCurrent();i+=6){
  const batch=ordered.slice(i,i+6);
  reranked.push(...await Promise.all(batch.map(async p=>{
   const data=await Promise.all(p.legs.map((l,j)=>j===0||l.boardAt-l.wait*60000-now<=45*60000?live(l):null));
   return retimePlan(c,p,now,data)||p;
  })));
 }
 return distinctOptions(reranked.length===ordered.length?reranked:out,12);
}

export function distinctOptions(plans,limit=8){
 const sorted=[...plans].sort(compareRecommended),seen=new Set(),out=[];
 const key=p=>p.legs.map(l=>[l.source,l.line,l.direction,l.destination].join('|')).join('>');
 const take=p=>{if(!p||out.length>=limit||seen.has(key(p)))return;seen.add(key(p));out.push(p);};
 take(sorted[0]);take(sorted.find(p=>p.transfers===0));take([...sorted].sort(compareFastest)[0]);
 take([...sorted].sort((a,b)=>a.walking-b.walking||compareRecommended(a,b))[0]);
 destinationAlternatives(sorted,p=>[p.legs.at(-1).source,p.legs.at(-1).line].join('|'),p=>p.walkEnd).slice(0,Math.min(5,Math.floor(limit*5/12))).forEach(take);
 const firstKey=p=>[p.legs[0].source,p.legs[0].line,p.legs[0].direction].join('|');
 const first=new Set(out.map(firstKey));
 for(const p of sorted){if(out.length>=Math.ceil(limit*.75))break;const k=firstKey(p);if(!first.has(k)){take(p);first.add(k);}}
 sorted.forEach(take);return out.sort(compareRecommended);
}
