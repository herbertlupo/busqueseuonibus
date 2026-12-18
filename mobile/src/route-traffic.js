// Route-scoped traffic presentation. Occurrence ids never include polling time.
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const unique=a=>[...new Set(a.filter(Boolean))];
const colors={moderate:'#eab308',heavy:'#dc2626',stopped:'#991b1b',closed:'#701a35'};
export const trafficLegend=[
 ['moderate','Lento'],['heavy','Intenso'],['stopped','Parado'],['closed','Interditado']
].map(([level,label])=>({level,label,color:colors[level]}));
export function severity(row){
 const label=norm(row.label),category=String(row.category??'');
 if(/interdicao|bloqueio|intransitavel|via fechada/.test(label)||['8','roadClosed'].includes(category))return 4;
 if(row.speed===0||/transito parado/.test(label))return 3;
 if(/acidente|faixa interditada|alagamento/.test(label)||Number.isFinite(row.speed)&&row.speed<=10||row.delay>=180)return 2;
 if(/velocidade baixa|lentidao|transito lento|congestionamento|obra/.test(label))return 1;
 return 0;
}
export const segmentColor=r=>colors[({1:'moderate',2:'heavy',3:'stopped',4:'closed'})[severity(r)]]||colors.moderate;
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const road=r=>norm(r.road||String(r.label||'').split(' · ').at(-1));
const kind=r=>/congestionamento|velocidade baixa|lentidao|transito/.test(norm(r.label))?'traffic':norm(String(r.label||'').split(' · ')[0]);
const spanTouch=(a,b,gap)=>a.leg===b.leg&&a.start<=b.end+gap&&b.start<=a.end+gap;
function related(a,b){
 if(a.id===b.id||a.source==='SPTrans informativos'&&b.source===a.source&&a.url&&a.url===b.url)return true;
 if(!a.spans?.length||!b.spans?.length||kind(a)!==kind(b))return false;
 const sameRoad=road(a)&&road(a)===road(b);
 return a.spans.some(s=>b.spans.some(t=>spanTouch(s,t,sameRoad?20:-1)));
}
function mergeSpanLengths(spans){
 let distance=0;
 // Each leg's union, not the sum of duplicate provider coverage.
 for(const leg of unique(spans.map(s=>String(s.leg)))){
  const ranges=spans.filter(s=>String(s.leg)===leg).sort((a,b)=>a.start-b.start);
  let start=-1,end=-1;
  for(const s of ranges){if(s.start>end){distance+=Math.max(0,end-start);start=s.start;end=s.end;}else end=Math.max(end,s.end);}
  distance+=Math.max(0,end-start);
 }
 return Math.round(distance);
}
export function groupRouteAlerts(rows){
 const groups=[];
 for(const row of rows){
  if(!row?.id)continue;
  const matches=groups.filter(group=>group.some(other=>related(row,other)));
  const joined=[row,...matches.flat()];
  for(const g of matches)groups.splice(groups.indexOf(g),1);
  groups.push(joined);
 }
 return groups.map(group=>{
  group.sort((a,b)=>severity(b)-severity(a)||String(a.id).localeCompare(String(b.id)));
  const main=group[0],aliases=unique(group.map(r=>r.source==='SPTrans informativos'&&r.url?'sp:'+r.url:r.id)).sort();
  const spans=group.flatMap(r=>(r.spans||[]).map(s=>({...s,level:severity(r)}))),lines=unique(group.flatMap(r=>[r.line,...(r.lines||[])]));
  const distance=mergeSpanLengths(spans);
  return {...main,id:aliases[0],aliases,lines,line:undefined,spans,point:!spans.length&&group.some(r=>r.point),affectedDistance:spans.length?distance:undefined,description:main.description};
 });
}
// Only confirmed, material disruptions are counted. Uncertain or scheduled
// reports may still be read separately within the selected route.
export function isNotifiable(row,now=Date.now()){
 if(!row?.id||row.stale||row.end&&row.end<=now||row.point||row.possibleImpact||/programado|confirme|comunicado|não confirmado/i.test(row.status||'')||/retorno ao itinerário|retorno ao trajeto/i.test(row.label||''))return false;
 if(row.windows?.length&&!row.windows.some(w=>w.start<=now&&w.end>now))return false;
 if(row.official)return /em vigor|ativa|ativo/i.test(row.status||'')&&!!row.lines?.length;
 return !!row.spans?.length&&severity(row)>=2;
}
export function createReadState(storage,now=()=>Date.now()){
 const key='bso.traffic.read.v1',maxAge=7*86400000;
 let seen={};
 try{const old=JSON.parse(storage?.getItem(key)||'{}');if(old&&typeof old==='object'&&!Array.isArray(old))seen=old;}catch{}
 const ids=r=>r.aliases?.length?r.aliases:[r.id];
 const level=r=>Math.max(severity(r),r.official?1:0);
 const unread=r=>!ids(r).some(id=>seen[id]&&now()-seen[id].at<maxAge&&seen[id].level>=level(r));
 const mark=rows=>{
  for(const r of rows)for(const id of ids(r))seen[id]={at:now(),level:level(r)};
  seen=Object.fromEntries(Object.entries(seen).filter(([,v])=>v&&now()-v.at<maxAge).sort((a,b)=>b[1].at-a[1].at).slice(0,1000));
  try{storage?.setItem(key,JSON.stringify(seen));}catch{}
 };
 return {unread,mark};
}
// Split overlaps at exact boundaries and draw only the highest severity.
export function trafficSegments(rows){
 const edges=new Map();
 for(const row of rows){
  for(const span of row.spans||[]){
   const level=span.level??severity(row);if(!level)continue;
   const key=span.leg+':'+span.edge,items=edges.get(key)||[];
   items.push({row,span,level});edges.set(key,items);
  }
 }
 const pieces=[];
 for(const items of edges.values()){
  const limits=[...new Set(items.flatMap(({span})=>[span.from,span.to]))].sort((a,b)=>a-b);
  for(let i=1;i<limits.length;i++){
   const from=limits[i-1],to=limits[i],mid=(from+to)/2;
   const best=items.filter(({span})=>span.from<=mid&&span.to>=mid).sort((a,b)=>b.level-a.level||String(a.row.id).localeCompare(String(b.row.id)))[0];
   if(!best)continue;
   const {row,span,level}=best;
   pieces.push({row,level,leg:span.leg,edge:span.edge,from,to,points:[lerp(span.a,span.b,from),lerp(span.a,span.b,to)],color:colors[({1:'moderate',2:'heavy',3:'stopped',4:'closed'})[level]]});
  }
 }
 pieces.sort((a,b)=>a.leg-b.leg||a.edge-b.edge||a.from-b.from);
 const out=[];
 for(const part of pieces){
  const last=out.at(-1);
  if(last&&last.leg===part.leg&&last.row.id===part.row.id&&last.level===part.level&&last.points.at(-1).every((v,i)=>Math.abs(v-part.points[0][i])<1e-9))last.points.push(part.points[1]);
  else out.push({...part});
 }
 return out;
}


// Bus stops use the same geometry as the colored path. Snap only their visual
// position (never the stop's stored coordinates or its boarding/GPS logic).
const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const metric=([lat,lon])=>[lon*102000,lat*111200];
function nearestOnPath(point,points){
 if(!validPoint(point)||!Array.isArray(points))return null;
 const p=metric(point);let best=null;
 for(let i=1;i<points.length;i++){
  if(!validPoint(points[i-1])||!validPoint(points[i]))continue;
  const a=metric(points[i-1]),b=metric(points[i]),dx=b[0]-a[0],dy=b[1]-a[1],n=dx*dx+dy*dy;
  if(!n)continue;
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/n));
  const d=Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
  if(!best||d<best.distance)best={distance:d,point:lerp(points[i-1],points[i],t)};
 }
 return best;
}
export function snapStopToRoute(point,points,maxDistance=24){
 const hit=nearestOnPath(point,points);
 return hit&&hit.distance<=maxDistance?hit.point:point;
}
export function trafficColorAtStop(point,leg,segments,maxDistance=2){
 let best=null;
 for(const segment of segments||[]){
  if(segment.leg!==leg)continue;
  const hit=nearestOnPath(point,segment.points);
  if(hit&&hit.distance<=maxDistance&&(!best||segment.level>best.level))best=segment;
 }
 return best?.color||null;
}
export function journeyStopStyle(lineColor,trafficColor,{passed=false,next=false}={}){
 const color=passed?'#71818a':trafficColor||lineColor||'#30434b';
 return {color,fillColor:passed?'#9ca8ae':next?color:'#fff',weight:next?3:2.2,radius:next?6:4.5};
}
const levelTitle={1:'Trânsito lento',2:'Trânsito intenso',3:'Trânsito parado',4:'Via interditada'};
export function trafficPopupSummary(part){
 const row=part.row||{},label=String(row.label||'');
 // A grouped report can cover stretches with different colors. The tapped
 // stretch's level, not the maximum level of the group, determines its title.
 const specific=/acidente|alagamento|obra|faixa interditada/i.test(label);
 const title=specific?label.split(' · ')[0]:levelTitle[part.level]||'Ocorrência no trajeto';
 const road=String(row.road||label.split(' · ').slice(1).join(' · ')||'').trim();
 const lines=unique([row.line,...(row.lines||[])]).slice(0,2).join(' · ');
 const distance=Math.round((part.points||[]).slice(1).reduce((n,p,i)=>{const a=metric(part.points[i]),b=metric(p);return n+Math.hypot(a[0]-b[0],a[1]-b[1]);},0));
 const extent=distance>=1000?(distance/1000).toFixed(1).replace('.',',')+' km':distance+' m';
 // Delay and speed belong to the provider report, not a prediction for the bus.
 const detail=row.stale?'Dados da última consulta':Number.isFinite(row.delay)&&row.delay>0&&severity(row)===part.level?'Atraso viário +'+Math.ceil(row.delay/60)+' min':Number.isFinite(row.speed)&&severity(row)===part.level?row.speed+' km/h':'';
 return {title,subtitle:[road,lines].filter(Boolean).join(' · '),detail:[extent,detail].filter(Boolean).join(' · ')};
}
