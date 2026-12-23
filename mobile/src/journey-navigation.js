import {distance} from './catalog.js';
export const BUS_COLORS=['#087f83','#df711d','#7557b5'];
export const WALK_COLOR='#52616d';
export function stylePlan(plan){
 const used=new Set();
 return {...plan,legs:plan.legs.map((leg,i)=>{
  const lineColor=/^#[0-9a-f]{6}$/i.test(leg.color||'')&&!/^#(ffffff|000000)$/i.test(leg.color)?leg.color.toLowerCase():leg.source&&leg.source!=='SPTrans'?'#294b9a':BUS_COLORS[i%BUS_COLORS.length];
  let color=lineColor;if(used.has(color))color=BUS_COLORS.find(c=>!used.has(c))||BUS_COLORS[i%BUS_COLORS.length];used.add(color);
  return {...leg,lineColor,color};
 })};
}
export function walkingSegments(p){
 const first=p.legs[0],last=p.legs.at(-1),out=[{id:'walk-start',from:p.origin,to:first.from,meters:p.walkStart,minutes:p.walkStartMinutes??Math.ceil(p.walkStart/75)}];
 for(let i=1;i<p.legs.length;i++){const tr=p.connections?.[i-1]||(i===1?p.transfer:null);if(tr)out.push({id:'walk-'+i,from:tr.from,to:tr.to,meters:tr.meters,minutes:tr.minutes??Math.ceil(tr.meters/75)});}
 out.push({id:'walk-end',from:last.to,to:p.dest,meters:p.walkEnd,minutes:p.walkEndMinutes??Math.ceil(p.walkEnd/75)});return out;
}
export function parseWalking(data,from,to){
 const f=data?.features?.[0],g=f?.geometry,props=f?.properties;
 if(!g||!Number.isFinite(props?.distance)||props.distance<0||!Number.isFinite(props?.time)||props.time<0)throw Error('Rota a pé inválida');
 const lines=g.type==='MultiLineString'?g.coordinates:g.type==='LineString'?[g.coordinates]:[];
 if(!Array.isArray(lines)||!lines.length||lines.some(l=>!Array.isArray(l)||l.length<2||l.some(pt=>!Array.isArray(pt)||!Number.isFinite(pt[0])||!Number.isFinite(pt[1])||Math.abs(pt[0])>180||Math.abs(pt[1])>90)))throw Error('Geometria inválida');
 const points=lines.map(l=>l.map(([lon,lat])=>[lat,lon]));
 const near=(p,q)=>distance(p,{lat:q[0],lon:q[1]});
 if(near(from,points[0][0])>80||near(to,points.at(-1).at(-1))>80)throw Error('Rota distante dos pontos');
 const gap=(a,b)=>distance({lat:a[0],lon:a[1]},{lat:b[0],lon:b[1]});
 let length=0;
 for(const [i,line] of points.entries()){
  if(i&&gap(points[i-1].at(-1),line[0])>35)throw Error('Rota descontínua');
  for(let j=1;j<line.length;j++)length+=gap(line[j-1],line[j]);
 }
 if(props.distance>40&&(length<props.distance*.7||length>props.distance*1.35+20))throw Error('Distância não corresponde ao traçado');
 return {points,meters:Math.round(props.distance),minutes:Math.ceil(props.time/60),approximate:false};
}
function deadline(p,ms){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Tempo limite da caminhada')),ms);})]).finally(()=>clearTimeout(timer));}
export function createWalkingRouter(http,{timeout=10000,maxCache=64}={}){
 const cache=new Map(),pending=new Map();
 async function fetchSegment(s,key){
  if(![s.from.lat,s.from.lon,s.to.lat,s.to.lon].every(Number.isFinite))throw Error('Coordenadas inválidas');
  if(distance(s.from,s.to)<5)return {points:[[[s.from.lat,s.from.lon],[s.to.lat,s.to.lon]]],meters:Math.round(distance(s.from,s.to)),minutes:0,approximate:false};
  const query=new URLSearchParams({waypoints:[s.from,s.to].map(p=>p.lat+','+p.lon).join('|'),mode:'walk',format:'geojson',units:'metric',lang:'pt',apiKey:key});
  const r=await deadline(http.get({url:'https://api.geoapify.com/v1/routing?'+query,connectTimeout:8000,readTimeout:timeout}),timeout+1000);
  if(r.status!==200)throw Error('Roteamento indisponível');
  return parseWalking(typeof r.data==='string'?JSON.parse(r.data):r.data,s.from,s.to);
 }
 async function routeSegment(s,key){
  const k=key+'|'+[s.from.lat,s.from.lon,s.to.lat,s.to.lon].join(',');
  if(cache.has(k))return cache.get(k);
  if(!pending.has(k)){const work=fetchSegment(s,key).then(v=>{cache.set(k,v);if(cache.size>maxCache)cache.delete(cache.keys().next().value);return v;}).finally(()=>pending.delete(k));pending.set(k,work);}
  return pending.get(k);
 }
 const route=async(plan,key)=>{
  const entries=await Promise.all(walkingSegments(plan).map(async s=>{
   try{return [s.id,await routeSegment(s,key)];}
   catch{return [s.id,{points:[[[s.from.lat,s.from.lon],[s.to.lat,s.to.lon]]],meters:s.meters,minutes:s.minutes,approximate:true}];}
  }));
  return Object.fromEntries(entries);
 };
 route.segment=routeSegment;return route;

}
export function walkInfo(p,id,meters,minutes){return p.walkRoutes?.[id]||{meters,minutes,approximate:true};}
export function walkTotal(p){const segments=walkingSegments(p);return segments.reduce((n,s)=>n+(p.walkRoutes?.[s.id]?.meters??s.meters),0);}
export function navigationStatus(p){
 if(!p.walkRoutes)return 'Estimativa inicial GTFS · buscando caminhadas pelas ruas…';
 const missing=Object.values(p.walkRoutes).some(s=>s.approximate);
 const risk=walkingSegments(p).some(s=>{if(s.id==='walk-end')return false;const i=s.id==='walk-start'?0:Number(s.id.slice(5));return (p.walkRoutes[s.id]?.minutes??s.minutes)>s.minutes+(p.legs[i]?.wait||0);});
 return (missing?'Algumas caminhadas são aproximadas. ':'')+(risk?'A caminhada pode ultrapassar a espera prevista; recalcule antes de embarcar.':'');
}
