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
function project(point,lines){
 let best=null,along=0;
 const p=m(point);
 for(const [lineIndex,line] of lines.entries()){
  for(let k=1;k<line.length;k++){
   const a=m(line[k-1]),b=m(line[k]),dx=b[0]-a[0],dy=b[1]-a[1],size=Math.hypot(dx,dy);
   if(!size)continue;
   const t=clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(size*size));
   const distance=Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
   if(!best||distance<best.distance)best={distance,along:along+t*size,lineIndex,index:k,point:lerp(line[k-1],line[k],t)};
   along+=size;
  }
 }
 return {best,total:along};
}
export function walkingProgress(stage,position,route=stage.route){
 const lines=walkLines(route?.points),q=position?.coords,p=q?[q.latitude,q.longitude]:null;
 const good=valid(p)&&Number.isFinite(q.accuracy)&&q.accuracy<=65;
 const targetDistance=valid(p)?dist(p,coord(stage.target)):null;
 const arrived=good&&targetDistance<=Math.max(18,Math.min(32,q.accuracy+8));
 let passed=[],remaining=lines,meters=Number.isFinite(route?.meters)?route.meters:null,minutes=Number.isFinite(route?.minutes)?route.minutes:null,offRoute=false;
 if(good&&lines.length){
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
 if(arrived){passed=lines;remaining=[];meters=0;minutes=0;offRoute=false;}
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
 if(Number.isFinite(q.heading)&&q.heading>=0&&q.heading<360&&Number.isFinite(q.speed)&&q.speed>=.5)return q.heading;
 const a=prev?.coords,b=q;
 if(!a||!valid([a.latitude,a.longitude])||!valid([b.latitude,b.longitude])||!Number.isFinite(a.accuracy)||!Number.isFinite(b.accuracy)||a.accuracy>30||b.accuracy>30)return null;
 const p=[a.latitude,a.longitude],r=[b.latitude,b.longitude];
 if(dist(p,r)<Math.max(8,(a.accuracy+b.accuracy)*.65))return null;
 const x=m(p),y=m(r);return (Math.atan2(y[0]-x[0],y[1]-x[1])*180/Math.PI+360)%360;
}
