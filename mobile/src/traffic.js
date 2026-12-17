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
  let points=leg.points?.length>1?leg.points:leg.stops.map(s=>[s.lat,s.lon]);
  if(!points.every(valid))return [];
  if(state?.active && i===state.legIndex && state.phase==='riding' && state.last>0){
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
  return points.length>1?[{line:leg.line,source:leg.source||'SPTrans',direction:leg.direction,points}]:[];
 });
}
export function match(legs,events){
 const hits=new Map();
 for(const leg of legs){
  const path=leg.points.map(xy);
  const segments=path.slice(1).map((b,i)=>[path[i],b]).filter(([a,b])=>a[0]!==b[0]||a[1]!==b[1]);
  for(const e of events){
   const pts=e.points.map(xy), point=pts.length===1;
   outer:for(let i=0;i<(point?1:pts.length-1);i++){
    const c=pts[i],d=pts[i+1]||c;
    for(const [a,b] of segments){
     if(Math.max(c[0],d[0])+22<Math.min(a[0],b[0])||Math.min(c[0],d[0])-22>Math.max(a[0],b[0])||
        Math.max(c[1],d[1])+22<Math.min(a[1],b[1])||Math.min(c[1],d[1])-22>Math.max(a[1],b[1]))continue;
     if(point){if(projection(c,a,b).d>16)continue;}
     else {
      const x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1];
      if(x*u+y*v<=0.82*Math.hypot(x,y)*Math.hypot(u,v))continue;
      const left=projection(c,a,b),right=projection(d,a,b);
      if(right.t<=left.t||Math.min(left.d,right.d,projection(a,c,d).d,projection(b,c,d).d)>20)continue;
     }
     const id=leg.line+'|'+e.id;
     if(!hits.has(id))hits.set(id,{...e,line:leg.line,point,at:point?e.points[i]:[a[1]/111200,a[0]/102000]});
     break outer;
    }
   }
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
  const points=coords.map(flip);
  if(!points.every(valid))return [];
  const label=({1:'Acidente',2:'Neblina',3:'Condição perigosa',4:'Chuva',5:'Gelo',6:'Congestionamento',7:'Faixa interditada',8:'Interdição',9:'Obras',10:'Vento',11:'Alagamento',14:'Veículo parado',accident:'Acidente',jam:'Congestionamento',roadClosed:'Interdição',roadWorks:'Obras',laneClosed:'Faixa interditada',flooding:'Alagamento'})[p.iconCategory]||p.events?.[0]?.description||'Ocorrência viária';
  return [{id:'tt:'+ (p.id||JSON.stringify(coords)),source:'TomTom',label:label+(p.from?' · '+p.from:''),points,description:Number.isFinite(p.delay)&&p.delay>0?'Atraso viário estimado: '+Math.ceil(p.delay/60)+' min (não é previsão do ônibus).':'',end:Date.parse(p.endTime)}];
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
   const points=(tags(line,'coordinates')[0]?.textContent||'').trim().split(/\s+/).map(s=>flip(s.split(',').map(Number)));
   if(points.length<2||!points.every(valid))continue;
   seen++;
   if(speed<=10)out.push({source:'SPTrans',id:'sp:'+name+points[0],label:'Velocidade baixa · '+speed+' km/h'+(name?' · '+name.slice(0,80):''),points});
  }
 }
 if(!seen||tags(doc,'parsererror').length)throw Error('Sem medições legíveis');
 return out;
}
