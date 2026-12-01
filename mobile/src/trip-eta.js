// Estimate time to the final bus stop, not the final pedestrian destination.
// Source: ordered GTFS stop times, then actual phone-GPS passage timestamps.
const valid=n=>Number.isFinite(n)&&n>=0;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export function timingProfile(leg){
 const count=leg?.stops?.length;
 const total=leg?.timing?.rideMinutes??leg?.minutes;
 if(!Number.isInteger(count)||count<2||!valid(total)||total<=0)return null;
 const raw=leg?.timing?.stopMinutes??leg?.stopMinutes;
 if(Array.isArray(raw)&&raw.length===count&&raw.every((n,i)=>valid(n)&&(i===0||n>=raw[i-1]))&&raw.at(-1)>raw[0]){
  const span=raw.at(-1)-raw[0];
  return raw.map(n=>(n-raw[0])*total/span);
 }
 return Array.from({length:count},(_,i)=>total*i/(count-1));
}
export function sameTrip(a,b){
 return !!a?.legs?.length&&a.legs.length===b?.legs?.length&&a.legs.every((l,i)=>{
  const r=b.legs[i];
  return l.line===r.line&&(l.source||'SPTrans')===(r.source||'SPTrans')&&l.stops?.length===r.stops?.length&&l.stops?.every((p,j)=>p.lat===r.stops[j].lat&&p.lon===r.stops[j].lon);
 });
}
export function estimateTripEta(s,now=Date.now()){
 if(!s?.active||!Number.isFinite(now))return null;
 const legs=s.plan?.legs,i=s.legIndex;
 if(!Array.isArray(legs)||!Number.isInteger(i)||i<0||i>=legs.length)return null;
 if(s.phase==='walking')return {minutes:0,arrivalAt:now,arrived:true};
 const leg=legs[i],profile=timingProfile(leg);
 if(!profile)return null;
 let later=0;
 for(let j=i+1;j<legs.length;j++){
  const p=timingProfile(legs[j]);if(!p)return null;
  later+=p.at(-1)+(valid(legs[j].timing?.connectionMinutes)?legs[j].timing.connectionMinutes:0)+(valid(legs[j].timing?.waitMinutes)?legs[j].timing.waitMinutes:0);
 }
 let remaining=0;
 if(s.phase==='waiting'){
  const board=leg.timing?.boardAt;
  const wait=Number.isFinite(board)&&board>now?Math.min(90,(board-now)/60000):0;
  remaining=profile.at(-1)+wait;
 }else if(s.phase==='riding'){
  if(s.gpsFresh===false)return null;
  if(!Number.isInteger(s.last)||s.last<0||s.last>=profile.length)return null;
  const last=s.last,base=profile[last],passed=s.progressAt,boarded=s.boardedAt;
  // Use a regularized observed travel-time ratio, so one red light or
  // one short segment cannot wildly change the prediction.
  let factor=1;
  if(last>0&&base>0&&valid(boarded)&&valid(passed)&&boarded>0&&passed>=boarded&&passed<=now+15000){
   const actual=(passed-boarded)/60000;
   factor=clamp((actual+2)/(base+2),.5,3);
  }
  if(last===profile.length-1)remaining=0;
  else{
   const next=Math.max(0,profile[last+1]-base)*factor;
   const elapsed=valid(passed)&&passed>0&&passed<=now?Math.min(180,(now-passed)/60000):0;
   // Do not claim arrival just because the expected segment time ran out.
   remaining=Math.max(Math.min(.5,Math.max(.1,next)),next-elapsed)+(profile.at(-1)-profile[last+1])*factor;
  }
 }else if(s.phase==='alight')remaining=0;
 else return null;
 const minutes=Math.max(0,remaining+later);
 return {minutes,arrivalAt:now+minutes*60000,arrived:s.phase==='alight'&&i===legs.length-1};
}
