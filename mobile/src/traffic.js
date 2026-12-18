// Coordinates inside the planner are [latitude, longitude]. Providers use lon,lat.
const valid = p => Array.isArray(p) && p.length===2 && p.every(Number.isFinite) && Math.abs(p[0])<=90 && Math.abs(p[1])<=180;
const flip = ([x,y]) => [y,x];
const xy = ([lat,lon]) => [lon*102000,lat*111200]; // local metric approximation for São Paulo
function projection(p,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1],n=dx*dx+dy*dy;
 const t=Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(n||1)));
 return {d:Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy),t};
}
export function remaining(plan,state){
 if(state?.active && state.phase==='walking')return [];
 return plan.legs.flatMap((leg,i)=>{
  if(state?.active && (i<state.legIndex || (i===state.legIndex && state.phase==='alight')))return [];
  let points=leg.points?.length>1?leg.points:(leg.stops||[]).map(s=>[s.lat,s.lon]);
  if(!points.every(valid))return [];
  if(state?.active && i===state.legIndex && state.phase==='riding' && state.last>0 && leg.stops?.length){
   if(state.last>=leg.stops.length-1)return [];
   const s=leg.stops[state.last],p=xy([s.lat,s.lon]);
   let best=Infinity,cut=0;
   for(let k=1;k<points.length;k++){
    const {d,t}=projection(p,xy(points[k-1]),xy(points[k]));
    if(d<best){best=d;cut=k-1+t;}
   }
   const j=Math.floor(cut),a=points[j],b=points[j+1]||a;
   points=[a.map((v,k)=>v+(b[k]-v)*(cut-j)),...points.slice(j+1)];
  }
  return points.length>1?[{line:leg.line,source:leg.source||'SPTrans',direction:leg.direction,points,stops:state?.active&&i===state.legIndex&&state.phase==='riding'?(leg.stops||[]).slice(state.last||0):leg.stops,approximate:leg.approximate||!leg.points?.length,legIndex:i}]:[];
 });
}
// Clip each directed incident to the actual route geometry, never to a whole
// leg or a radius around the map. Segment fractions are in route order.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const clamp=t=>Math.max(0,Math.min(1,t));
export function match(legs,events){
 const hits=new Map();
 for(const [legIndex,leg] of legs.entries()){
  if(!leg.points?.every(valid)||leg.points.length<2)continue;
  const path=leg.points.map(xy),offsets=[0];
  const bounds=[0,1].map(j=>[Math.min(...path.map(p=>p[j]))-16,Math.max(...path.map(p=>p[j]))+16]);
  for(let i=1;i<path.length;i++)offsets.push(offsets[i-1]+Math.hypot(...sub(path[i],path[i-1])));
  for(const e of events){
   if(!e.points?.length||!e.points.every(valid))continue;
   const pts=e.points.map(xy),point=pts.length===1,spans=[];
   if(bounds.some(([min,max],j)=>pts.every(p=>p[j]<min)||pts.every(p=>p[j]>max)))continue;
   let nearest=null;
   for(let k=1;k<path.length;k++){
    const a=path[k-1],b=path[k],v=sub(b,a),length=Math.hypot(...v);
    if(length<.01)continue;
    if(point){
     const q=projection(pts[0],a,b);
     if(q.d<=16&&(!nearest||q.d<nearest.d))nearest={d:q.d,at:lerp(leg.points[k-1],leg.points[k],q.t)};
     continue;
    }
    for(let i=1;i<pts.length;i++){
     const c=pts[i-1],d=pts[i],u=sub(d,c),n=Math.hypot(...u);
     // Require close, similarly directed geometry; crossing/opposite streets fail.
     if(n<.01||dot(v,u)<=.82*length*n)continue;
     if([0,1].some(j=>Math.max(c[j],d[j])+14<Math.min(a[j],b[j])||Math.min(c[j],d[j])-14>Math.max(a[j],b[j])))continue;
     const t0=dot(sub(c,a),v)/(length*length),t1=dot(sub(d,a),v)/(length*length);
     const from=clamp(t0),to=clamp(t1);
     if((to-from)*length<1)continue;
     // Distance to the provider line at both ends of the actual overlap.
     if([from,to].some(t=>projection(lerp(a,b,t),c,d).d>14))continue;
     if(!leg.approximate)spans.push({leg:leg.legIndex??legIndex,edge:k-1,from,to,start:offsets[k-1]+from*length,end:offsets[k-1]+to*length,a:leg.points[k-1],b:leg.points[k]});
     else if(!nearest)nearest={d:0,at:lerp(leg.points[k-1],leg.points[k],(from+to)/2)};
    }
   }
   if(!spans.length&&!nearest)continue;
   const id=leg.line+'|'+e.id,old=hits.get(id);
   const at=spans.length?lerp(spans[0].a,spans[0].b,spans[0].from):nearest.at;
   hits.set(id,{...e,line:leg.line,point:point||!!leg.approximate,at:old?.at||at,spans:[...(old?.spans||[]),...spans]});
  }
 }
 return [...hits.values()];
}

export function incidents(data,now=Date.now()){
 if(!Array.isArray(data?.incidents))throw Error('Formato de incidentes');
 return data.incidents.flatMap(({properties:p,geometry:g})=>{
  if(!p||!g||Date.parse(p.endTime)<=now||Date.parse(p.startTime)>now)return [];
  const coords=g.type==='Point'?[g.coordinates]:g.type==='LineString'?g.coordinates:[];
  if(!coords?.length||!coords.every(Array.isArray))return [];
  const points=coords.map(c=>flip(c.slice(0,2)));
  if(!points.every(valid))return [];
  const label=({1:'Acidente',2:'Neblina',3:'Condição perigosa',4:'Chuva',5:'Gelo',6:'Congestionamento',7:'Faixa interditada',8:'Interdição',9:'Obras',10:'Vento',11:'Alagamento',14:'Veículo parado',accident:'Acidente',jam:'Congestionamento',roadClosed:'Interdição',roadWorks:'Obras',laneClosed:'Faixa interditada',flooding:'Alagamento'})[p.iconCategory]||p.events?.[0]?.description||'Ocorrência viária';
  const delay=Number.isFinite(p.delayInSeconds)?p.delayInSeconds:Number.isFinite(p.delay)?p.delay:undefined;
  return [{id:'tt:'+ (p.id||JSON.stringify(points.map(q=>q.map(v=>Math.round(v*10000)/10000)))),source:'TomTom',road:p.from||'',category:p.iconCategory,delay,label:label+(p.from?' · '+p.from:''),points,description:Number.isFinite(delay)&&delay>0?'Atraso viário estimado: '+Math.ceil(delay/60)+' min (não é previsão do ônibus).':'',end:Date.parse(p.endTime)}];
 });
}

// Read standard non-ZIP64 KMZ via its central directory (also supports data descriptors).
export async function unpack(base64){
 if(typeof base64!=='string'||base64.length>16000000)throw Error('KMZ inválido');
 const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),view=new DataView(bytes.buffer);
 const short=i=>view.getUint16(i,true),long=i=>view.getUint32(i,true),decode=b=>new TextDecoder().decode(b);
 let end=bytes.length-22;
 while(end>=0&&end>=bytes.length-65557&&long(end)!==0x06054b50)end--;
 if(end<0||long(end)!==0x06054b50)throw Error('ZIP inválido');
 for(let i=0,k=long(end+16);i<short(end+10);i++){
  if(long(k)!==0x02014b50)throw Error('Diretório inválido');
  const name=decode(bytes.slice(k+46,k+46+short(k+28)));
  if(/\.kml$/i.test(name)){
   const pos=long(k+42),start=pos+30+short(pos+26)+short(pos+28),size=long(k+24);
   if(long(pos)!==0x04034b50||size>24000000||start+long(k+20)>end)throw Error('KMZ inválido');
   const body=bytes.subarray(start,start+long(k+20));
   if(short(k+10)===0&&body.length===size)return decode(body);
   if(short(k+10)!==8)throw Error('Compressão inválida');
   const reader=new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
   const result=new Uint8Array(size);let offset=0;
   try{while(true){const {value,done}=await reader.read();if(done)break;result.set(value,offset);offset+=value.length;}}
   finally{await reader.cancel();}
   if(offset!==size)throw Error('Arquivo incompleto');
   return decode(result);
  }
  k+=46+short(k+28)+short(k+30)+short(k+32);
 }
 throw Error('KML ausente');
}
export function speeds(xml){
 if(/<!DOCTYPE/i.test(xml))throw Error('KML inválido');
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 const tags=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
 const out=[];let seen=0;
 for(const mark of tags(doc,'Placemark')){
  const name=tags(mark,'name')[0]?.textContent.trim()||'';
  const text=[name,...['description','Data','SimpleData'].flatMap(t=>tags(mark,t).map(n=>(n.getAttribute('name')||'')+' '+n.textContent))].join(' ').replace(/<[^>]*>|&nbsp;/gi,' ');
  const m=text.match(/(\d{1,3}(?:[.,]\d+)?)\s*km\s*\/?\s*h/i)||text.match(/(?:velocidade(?:[ _]m[ée]dia)?|vel_med)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i);
  if(!m)continue;
  const speed=Number(m[1].replace(',','.'));
  if(speed>150)continue;
  for(const line of tags(mark,'LineString')){
   const points=(tags(line,'coordinates')[0]?.textContent||'').trim().split(/\s+/).map(s=>flip(s.split(',').slice(0,2).map(Number)));
   if(points.length<2||!points.every(valid))continue;
   seen++;
   if(speed<=20)out.push({source:'SPTrans',id:'sp:'+name+points[0],road:name,speed,label:'Velocidade baixa · '+speed+' km/h'+(name?' · '+name.slice(0,80):''),points});
  }
 }
 if(!seen||tags(doc,'parsererror').length)throw Error('Sem medições legíveis');
 return out;
}
