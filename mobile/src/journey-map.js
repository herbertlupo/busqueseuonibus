const validPair=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
const coord=p=>[p?.lat,p?.lon];
const color=c=>/^#[a-f0-9]{6}$/i.test(c||'')?c:'#245e9d';
export function legPoints(leg){
 const shape=Array.isArray(leg.points)?leg.points.filter(validPair):[];
 if(shape.length>=2)return shape;
 const stops=(leg.stops||[]).map(coord).filter(validPair);
 if(stops.length>=2)return stops;
 return [coord(leg.from),coord(leg.to)].filter(validPair);
}
export function drawJourney(L,map,layer,plan,alternatives=[],onSelect){
 if(!plan?.legs?.length)throw Error('Itinerário sem etapas');
 const selected=[],renderer=L.svg({padding:.5});
 const add=(points,options,main=true)=>{
  const valid=points.filter(validPair);if(valid.length<2)return;
  const path=L.polyline(valid,{renderer,...options}).addTo(layer);if(main)selected.push(path);return path;
 };
 const mark=(p,label,fillColor='#174b65',radius=7)=>{
  if(!validPair(coord(p)))return;
  const node=document.createElement('span');node.textContent=label;
  selected.push(L.circleMarker(coord(p),{renderer,radius,color:'#fff',weight:2,fillColor,fillOpacity:1}).bindTooltip(node).addTo(layer));
 };
 const walk=(a,b)=>add([coord(a),coord(b)],{color:'#8a969e',dashArray:'5 7',weight:4,interactive:false});
 for(const alt of alternatives)for(const leg of alt.legs||[]){
  add(legPoints(leg),{color:'#82929b',weight:5,opacity:.5},false)?.on('click',()=>onSelect?.(alt));
 }
 walk(plan.origin,plan.legs[0].from);
 for(const leg of plan.legs){
  const pts=legPoints(leg);
  add(pts,{color:document.documentElement.dataset.appearance==='dark'?'#b5c4cb':'#fff',weight:10,opacity:.9,interactive:false});
  add(pts,{color:color(leg.color),weight:6,opacity:1,interactive:false});
 }
 for(const tr of plan.connections||(plan.transfer?[plan.transfer]:[]))if(tr.meters>0)walk(tr.from,tr.to);
 walk(plan.legs.at(-1).to,plan.dest);
 for(const leg of plan.legs){mark(leg.from,'Embarque '+leg.line,color(leg.color));mark(leg.to,'Desembarque '+leg.line,color(leg.color));}
 mark(plan.origin,'Origem: '+(plan.origin?.name||''),'#174b65',9);
 mark(plan.dest,'Destino: '+(plan.dest?.name||''),'#d87832',9);
 const bounds=L.featureGroup(selected).getBounds();
 if(!bounds.isValid())throw Error('Itinerário sem coordenadas válidas');
 return {bounds,renderer};
}
