// Navigation for the selected itinerary. Walking stages are separate from native
// boarding/disembarkation: a phone near a point does NOT mean the bus was boarded.
const valid=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
const coord=p=>[p?.lat,p?.lon];
const m=([lat,lon])=>[lon*102000,lat*111200];
const dist=(a,b)=>{const x=m(a),y=m(b);return Math.hypot(x[0]-y[0],x[1]-y[1]);};
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const clamp=t=>Math.max(0,Math.min(1,t));
export function walkLines(points){
 const lines=valid(points?.[0])?[points]:points;
 return Array.isArray(lines)?lines.filter(l=>Array.isArray(l)&&l.length>=2&&l.every(valid)).map(l=>l.map(p=>p.slice(0,2))):[];
}
export function activeWalkingStage(plan,state){
 if(!state?.active||!plan?.legs?.length||!['waiting','walking'].includes(state.phase))return null;
 const i=state.legIndex,leg=plan.legs[i];if(!leg)return null;
 const end=state.phase==='walking';
 const connection=i>0?(plan.connections?.[i-1]||(i===1?plan.transfer:null)):null;
 const from=end?(leg.to||leg.stops?.at(-1)):i===0?plan.origin:(connection?.from||plan.legs[i-1]?.to||plan.legs[i-1]?.stops?.at(-1));
 const target=end?plan.dest:(leg.from||leg.stops?.[0]);
 if(!valid(coord(target)))return null;
 const id=end?'walk-end':i===0?'walk-start':'walk-'+i;
 const saved=plan.walkRoutes?.[id],lines=walkLines(saved?.points);
 const length=valid(coord(from))?dist(coord(from),coord(target)):0;
 const route=lines.length?{...saved,points:lines}:{points:valid(coord(from))?[[coord(from),coord(target)]]:[],meters:length,minutes:Math.ceil(length/75),approximate:true};
 return {id,line:leg.line,target,route,final:end,kind:end?'destination':i===0?'boarding':'transfer'};
}
function project(point,lines,min=0,max=Infinity){
 let best=null,along=0;
 const p=m(point);
 for(const [lineIndex,line] of lines.entries()){
  for(let k=1;k<line.length;k++){
   const a=m(line[k-1]),b=m(line[k]),dx=b[0]-a[0],dy=b[1]-a[1],size=Math.hypot(dx,dy);
   if(!size)continue;
   if(along+size<min||along>max){along+=size;continue;}
   const t=Math.max(clamp((min-along)/size),Math.min(clamp((max-along)/size),clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(size*size))));
   const distance=Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
   if(!best||distance<best.distance)best={distance,along:along+t*size,lineIndex,index:k,point:lerp(line[k-1],line[k],t)};
   along+=size;
  }
 }
 return {best,total:along};
}
// Keep stop dots aligned with the line without changing the original boarding
// or navigation coordinates. A distant stop is never relocated visually.
export function snapStopToRoute(point,points,maxDistance=24){
 if(!valid(point))return point;
 const hit=project(point,walkLines(points)).best;
 return hit&&hit.distance<=maxDistance?hit.point:point;
}
export function walkingProgress(stage,position,route=stage.route){
 const lines=walkLines(route?.points),q=position?.coords,p=q?[q.latitude,q.longitude]:null;
 const good=valid(p)&&Number.isFinite(q.accuracy)&&q.accuracy<=65;
 const targetDistance=valid(p)?dist(p,coord(stage.target)):null;
 const arrived=good&&targetDistance<=Math.max(18,Math.min(32,q.accuracy+8));
 let passed=[],remaining=lines,meters=Number.isFinite(route?.meters)?route.meters:null,minutes=Number.isFinite(route?.minutes)?route.minutes:null,offRoute=false;
 if(good&&lines.length&&!route?.approximate){
  const {best,total}=project(p,lines);
  offRoute=!!best&&best.distance>Math.max(35,q.accuracy*1.4);
  if(best&&!offRoute&&total>0){
   const {lineIndex,index,point}=best,line=lines[lineIndex];
   passed=[...lines.slice(0,lineIndex),[...line.slice(0,index),point]].filter(l=>l.length>=2);
   remaining=[[point,...line.slice(index)],...lines.slice(lineIndex+1)].filter(l=>l.length>=2);
   const ratio=clamp(1-best.along/total);
   meters=Math.round((Number.isFinite(route.meters)?route.meters:total)*ratio);
   minutes=meters===0?0:Math.max(1,Math.ceil((Number.isFinite(route.minutes)?route.minutes:total/75)*ratio));
  }
 }
 if(route?.approximate&&good&&targetDistance!=null){meters=Math.round(targetDistance);minutes=Math.ceil(meters/75);}
 if(arrived){passed=route?.approximate?[]:lines;remaining=[];meters=0;minutes=0;offRoute=false;}
 return {good,arrived,offRoute,approximate:!!route?.approximate,remaining,passed,meters,minutes,targetDistance};
}
export function walkingText(stage,progress,hasPosition){
 if(progress.arrived)return {title:stage.final?'Você chegou ao destino':'Você chegou ao ponto',detail:stage.final?'Confirme a chegada':'Aguarde a linha '+stage.line};
 const title=stage.final?'Caminhe até o destino':stage.kind==='transfer'?'Caminhe até a baldeação':'Caminhe até o ponto';
 if(!hasPosition)return {title,detail:'Aguardando GPS…'};
 if(!progress.good)return {title,detail:'Localização com baixa precisão'};
 if(progress.offRoute)return {title,detail:'Fora do caminho planejado'};
 const distance=progress.meters==null?'':progress.meters>=1000?(progress.meters/1000).toFixed(1).replace('.',',')+' km':Math.round(progress.meters/5)*5+' m';
 return {title,detail:[progress.approximate&&distance?'Aprox. '+distance:distance,progress.minutes!=null&&progress.minutes>0?progress.minutes+' min':''].filter(Boolean).join(' · ')};
}
// A course is used only when the GPS actually provides heading or the phone
// moves far enough to estimate travel direction. No invented magnetic heading.
export function passengerHeading(prev,next){
 const q=next?.coords;if(!q)return null;
 if(Number.isFinite(q.heading)&&q.heading>=0&&q.heading<360&&Number.isFinite(q.speed)&&q.speed>=.5&&Number.isFinite(q.accuracy)&&q.accuracy<=30)return q.heading;
 const a=prev?.coords,b=q;
 if(!a||!valid([a.latitude,a.longitude])||!valid([b.latitude,b.longitude])||!Number.isFinite(a.accuracy)||!Number.isFinite(b.accuracy)||a.accuracy>30||b.accuracy>30)return null;
 const p=[a.latitude,a.longitude],r=[b.latitude,b.longitude];
 if(dist(p,r)<Math.max(8,(a.accuracy+b.accuracy)*.65))return null;
 const x=m(p),y=m(r);return (Math.atan2(y[0]-x[0],y[1]-x[1])*180/Math.PI+360)%360;
}

// Heading is clockwise from geographic north. Heading-up is a view choice,
// not a claim that a stationary phone points in the direction of a road.
export const wrapHeading=value=>((value%360)+360)%360;
export const headingDelta=(a,b)=>((b-a+540)%360)-180;
const bearing=(a,b)=>{const x=m(a),y=m(b);return wrapHeading(Math.atan2(y[0]-x[0],y[1]-x[1])*180/Math.PI);};
const gpsPair=p=>[p?.coords?.latitude,p?.coords?.longitude];
export function createPassengerCourse(){
 let anchor=null,last=null,heading=null,confirmedAt=0,stillSince=null;
 function reset(){anchor=null;last=null;heading=null;confirmedAt=0;stillSince=null;}
 function update(position,now=Date.now()){
  if(!position){reset();return null;}
  const q=position.coords,p=gpsPair(position),t=position.timestamp;
  if(!valid(p)||!Number.isFinite(q?.accuracy)||q.accuracy<0||q.accuracy>35||!Number.isFinite(t)||t>now+15000||now-t>15000){reset();return null;}
  if(last&&t<=last.timestamp)return heading!=null&&now-confirmedAt<=7000?heading:null;
  const stationary=Number.isFinite(q.speed)&&q.speed>=0&&q.speed<.45;
  if(stationary){
   stillSince??=t;anchor=position;last=position;
   // Ignore a brief zero-speed reading while moving, but show a dot at rest.
   if(t-stillSince<1500&&heading!=null&&now-confirmedAt<=3000)return heading;
   heading=null;confirmedAt=0;return null;
  }
  stillSince=null;
  if(!anchor||t-anchor.timestamp>16000)anchor=position;
  const traveled=dist(gpsPair(anchor),p),elapsed=(t-anchor.timestamp)/1000;
  const movement=elapsed>=.6&&traveled>=Math.max(9,(anchor.coords.accuracy+q.accuracy)*.65)&&traveled/elapsed<=45?bearing(gpsPair(anchor),p):null;
  const sensor=Number.isFinite(q.heading)&&q.heading>=0&&q.heading<360&&Number.isFinite(q.speed)&&q.speed>=.8?q.heading:null;
  let measured=movement??sensor;
  // Ignore a conflicting reported course when displacement establishes direction.
  if(movement!=null&&sensor!=null&&Math.abs(headingDelta(movement,sensor))<=35)measured=wrapHeading(movement+headingDelta(movement,sensor)*.65);
  if(movement!=null)anchor=position;
  if(measured!=null){
   const change=heading==null?0:headingDelta(heading,measured);
   // A lone, contradictory sensor fix is insufficient to turn the arrow backwards.
   if(heading!=null&&movement==null&&Math.abs(change)>100&&confirmedAt&&t-confirmedAt<4000){last=position;return heading;}
   heading=heading==null||Math.abs(change)>65&&movement!=null?measured:Math.abs(change)<4?heading:wrapHeading(heading+change*.48);
   confirmedAt=t;
  }
  last=position;
  if(now-confirmedAt>7000){heading=null;return null;}
  return heading;
 }
 return {update,reset};
}
// Presentation only: never feed interpolated GPS into boarding or stop progress.
// Interpolate from the actual displayed point on interruption; do not extrapolate.
export function createPassengerMotion(){
 let from=null,target=null,fromHeading=null,targetHeading=null,started=0,duration=0,lastFix=null;
 const sample=now=>{
  if(!target)return null;
  const t=duration?clamp((now-started)/duration):1,e=1-Math.pow(1-t,1/.65);
  return {point:lerp(from,target,e),heading:targetHeading==null?null:fromHeading==null?targetHeading:wrapHeading(fromHeading+headingDelta(fromHeading,targetHeading)*e),done:t>=1};
 };
 function update(position,heading,now,visualPoint=null){
  const q=position.coords,point=valid(visualPoint)?visualPoint:gpsPair(position),t=position.timestamp;
  if(lastFix&&t<=lastFix.timestamp)return sample(now);
  const previous=sample(now),interval=lastFix?t-lastFix.timestamp:0;
  const stationary=Number.isFinite(q.speed)&&q.speed>=0&&q.speed<.5;
  // Small drift at a stop should not move the arrow/camera. Real displacement
  // and poor-to-good fixes are still accepted immediately as a new target.
  const hold=target&&stationary&&lastFix?.coords.accuracy<=35&&q.accuracy<=35&&dist(target,point)<=Math.max(2,Math.min(10,q.accuracy*.65));
  const next=hold?target:point;
  from=previous?.point||next;fromHeading=previous?.heading??heading;target=next;targetHeading=heading;started=now;
  duration=previous&&interval>0&&interval<10000&&(dist(from,target)>.12||fromHeading!=null&&heading!=null&&Math.abs(headingDelta(fromHeading,heading))>.5)?Math.min(800,Math.max(180,interval*.8)):0;
  lastFix=position;return sample(now);
 }
 return {update,sample,target:()=>target,duration:()=>duration,reset(){from=target=null;fromHeading=targetHeading=null;started=duration=0;lastFix=null;}};
}
// The arrow indicates the forward direction of a verified itinerary. A noisy
// handset course must not turn a bus arrow sideways or backwards. Only snap
// its visual position within GPS uncertainty; raw fixes still drive progress.
export function navigationPose(position,course,guidance){
 const q=position?.coords,raw=gpsPair(position);
 const onRoute=Number.isFinite(guidance?.bearing)&&valid(guidance?.point)&&Number.isFinite(guidance?.offsetMeters)&&q?.accuracy>=0&&q.accuracy<=35;
 const heading=onRoute?guidance.bearing:Number.isFinite(course)?wrapHeading(course):null;
 const snap=onRoute&&guidance.offsetMeters<=Math.min(18,Math.max(5,q.accuracy+4));
 return {point:snap?guidance.point:raw,heading,onRoute};
}
export function cameraLeadPixels(height,heading,following=true){return following&&Number.isFinite(heading)&&Number.isFinite(height)?Math.min(140,Math.max(0,height*.18)):0;}
export function cameraWorldOffset(heading,lead){const r=(Number.isFinite(heading)?heading:0)*Math.PI/180;return [Math.sin(r)*lead,-Math.cos(r)*lead];}

function pointAt(lines,along){
 let remaining=Math.max(0,along);
 for(const line of lines)for(let i=1;i<line.length;i++){const size=dist(line[i-1],line[i]);if(size&&remaining<=size)return lerp(line[i-1],line[i],remaining/size);remaining-=size;}
 return lines.at(-1)?.at(-1);
}
function splitRoute(lines,best){
 const {lineIndex,index,point}=best,line=lines[lineIndex];
 return {passed:[...lines.slice(0,lineIndex),[...line.slice(0,index),point]].filter(l=>l.length>=2),remaining:[[point,...line.slice(index)],...lines.slice(lineIndex+1)].filter(l=>l.length>=2)};
}
// A forward bearing is derived from the verified route only, and never used as
// a phone-course measurement. Turn hints ignore short geometry noise.
export function routeGuidance(lines,position,{approximate=false,min=0,max=Infinity,tolerance=35,turnHints=true}={}){
 lines=walkLines(lines);const q=position?.coords,p=gpsPair(position);
 if(approximate||!lines.length||!valid(p)||!Number.isFinite(q?.accuracy)||q.accuracy<0||q.accuracy>35)return null;
 const {best,total}=project(p,lines,min,max);
 if(!best||best.distance>Math.min(tolerance,Math.max(12,q.accuracy*1.35))||total-best.along<3)return null;
 // Orient to the segment under the passenger, not a point beyond the next
 // bend. A long look-ahead chord produces a sideways arrow before a turn.
 const line=lines[best.lineIndex],a=line[best.index-1],b=line[best.index];
 const routeBearing=dist(a,b)>=2?bearing(a,b):bearing(pointAt(lines,Math.max(0,best.along-4)),pointAt(lines,Math.min(total,best.along+4)));
 let turn=null;
 if(turnHints&&lines.length===1){
  const line=lines[0];let at=0;
  for(let i=1;i<line.length-1;i++){
   at+=dist(line[i-1],line[i]);const ahead=at-best.along;if(ahead<8||ahead>180)continue;
   const before=pointAt(lines,Math.max(0,at-16)),after=pointAt(lines,Math.min(total,at+16));
   if(dist(before,line[i])<8||dist(line[i],after)<8)continue;
   const angle=headingDelta(bearing(before,line[i]),bearing(line[i],after));
   if(Math.abs(angle)>=42&&Math.abs(angle)<=145){turn={kind:angle>0?'right':'left',meters:Math.round(ahead/5)*5};break;}
  }
 }
 return {...splitRoute(lines,best),along:best.along,total,point:best.point,offsetMeters:best.distance,remainingMeters:Math.round(total-best.along),bearing:routeBearing,turn};
}
const stopProgressCache=new WeakMap();
function orderedStopProgress(leg,lines){
 let cache=stopProgressCache.get(leg);if(cache)return cache;
 let min=0;const positions=[];
 for(const stop of leg.stops||[]){
  const p=coord(stop);if(!valid(p))return null;
  const hit=project(p,lines,min).best;if(!hit||hit.distance>150)return null;
  min=hit.along;positions.push(min);
 }
 cache=positions;stopProgressCache.set(leg,cache);return cache;
}
export function busNavigation(leg,state,position){
 if(!leg||leg.approximate||!['riding','alight'].includes(state?.phase))return null;
 const lines=walkLines(leg.points),stops=leg.stops||[];
 if(!lines.length||stops.length<2)return null;
 const progress=orderedStopProgress(leg,lines);if(!progress)return null;
 const last=Math.max(0,Math.min(stops.length-1,Number.isFinite(state.last)?state.last:0)),next=Math.min(last+1,stops.length-1);
 if(state.phase==='alight')return {passed:lines,remaining:[],next:stops.at(-1),nextMeters:0,bearing:null};
 // Bound the projection by the confirmed stop sequence so crossing or parallel
 // sections of a looping bus line cannot jump the passenger ahead several stops.
 if(state.gpsFresh===false||state.gpsFresh==null&&!(state.synced||state.manualBoarded))return null;
 const guided=routeGuidance(lines,position,{min:Math.max(0,progress[last]-20),max:progress[next]+35,tolerance:35,turnHints:false});
 if(!guided)return null;
 return {...guided,next:stops[next],nextMeters:Math.max(0,Math.round(progress[next]-guided.along))};
}
