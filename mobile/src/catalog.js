const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export function distance(a,b){const rad=Math.PI/180;const h=Math.sin((b.lat-a.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));}
const inside=(s,p)=>s.lat>=Number(p.south??-90)&&s.lat<=Number(p.north??90)&&s.lon>=Number(p.west??-180)&&s.lon<=Number(p.east??180);
// Catalog is immutable for the lifetime of a loaded bundle.
const spatialIndexes=new WeakMap();
const CELL=.01;
function stopIndex(c){
 if(spatialIndexes.has(c))return spatialIndexes.get(c);
 const all=Object.values(c.stops),cells=new Map();
 for(const s of all){if(!Number.isFinite(s.lat)||!Number.isFinite(s.lon))continue;const k=Math.floor(s.lat/CELL)+':'+Math.floor(s.lon/CELL);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(s);}
 const index={all,cells};spatialIndexes.set(c,index);return index;
}
export function spatialStops(c,p={}){
 const i=stopIndex(c),a=[p.south,p.north,p.west,p.east].map(Number);
 if(a.some(n=>!Number.isFinite(n)))return i.all;
 const [south,north,west,east]=a;if(south>north||west>east)return [];
 const y0=Math.floor(south/CELL),y1=Math.floor(north/CELL),x0=Math.floor(west/CELL),x1=Math.floor(east/CELL);
 if((y1-y0+1)*(x1-x0+1)>4096)return i.all.filter(s=>inside(s,p));
 const rows=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)for(const s of i.cells.get(y+':'+x)||[])if(inside(s,p))rows.push(s);
 return rows;
}
const spDate=now=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).filter(p=>p.type!=='literal').reduce((o,p)=>(o[p.type]=p.value,o),{});
export function stopLines(c,id,now=new Date()){
 const out=new Map(),best=new Map(),date=spDate(now),base=Date.parse(date.year+'-'+date.month+'-'+date.day+'T00:00:00-03:00');
 for(const [tid,offset] of c.byStop[id]||[]){
  const t=c.trips[tid];if(!t)continue;const l=c.lines[t[0]],key=JSON.stringify([l.id,t[2],t[1]]);
  if(!out.has(key))out.set(key,{...l,destination:t[1],direction:t[2],headwayMinutes:null,windowStart:null,windowEnd:null});
  const service=c.services[t[4]]||['99999999','00000000'];
  for(const day of [-1,0,1]){
   const midnight=base+day*86400000,d=new Date(midnight-10800000),ymd=d.toISOString().slice(0,10).replaceAll('-',''),weekday=(d.getUTCDay()+6)%7;
   const exception=c.serviceExceptions?.[t[4]]?.[ymd];if(exception!==1&&(exception===2||ymd<service[0]||ymd>service[1]||!service[weekday+2]))continue;
   const departures=c.scheduledDepartures?.[tid]||[];const threshold=(+now-midnight)/1000-offset;let lo=0,hi=departures.length;while(lo<hi){const mid=(lo+hi)>>>1;if(departures[mid]<threshold)lo=mid+1;else hi=mid;}if(lo<departures.length){const departure=midnight+(departures[lo]+offset)*1000;if(departure-(+now)<(best.get(key)??Infinity)){best.set(key,departure-(+now));out.set(key,{...out.get(key),nextScheduled:new Date(departure).toISOString()});}}
   for(const [start,end,headway] of c.frequencies[tid]||[]){
    if(headway<=0||end<=start)continue;
    const a=midnight+(start+offset)*1000,b=midnight+(end+offset)*1000;
    if(b<=+now)continue;const score=Math.max(0,a-+now);
    if(score<(best.get(key)??Infinity)){best.set(key,score);out.set(key,{...out.get(key),headwayMinutes:Math.ceil(headway/60),windowStart:new Date(a).toISOString(),windowEnd:new Date(b).toISOString()});}
   }
  }
 }
 for(const p of c.routeOnlyStops?.[id]||[]){const l=c.lines[p.lineId];if(!l)continue;const key=JSON.stringify([l.id,p.direction,p.destination]);if(!out.has(key))out.set(key,{...l,destination:p.destination,direction:p.direction,headwayMinutes:null,windowStart:null,windowEnd:null});}
 return [...out.values()].sort((a,b)=>a.code.localeCompare(b.code)||a.direction.localeCompare(b.direction));
}
export function catalogApi(c,path,p={}){
 if(path==='/lines'){const q=norm(p.query).trim();return !q?[]:Object.values(c.lines).filter(l=>norm(l.code+' '+l.name+' '+(l.source||'SPTrans')+' '+(l.agency||'')).includes(q)||norm(l.code.replaceAll('-',''))===q).sort((a,b)=>(norm(a.code)===q?0:norm(a.code).startsWith(q)?1:2)-(norm(b.code)===q?0:norm(b.code).startsWith(q)?1:2)||a.code.localeCompare(b.code)).slice(0,40);}
 if(path==='/stops/nearby'){
  const lat=Number(p.lat),lon=Number(p.lon);
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('Coordenadas inválidas');
  const limit=Number.isFinite(Number(p.limit))?Math.max(1,Math.min(12,Math.floor(Number(p.limit)))):2;
  const radius=p.radius==null?Infinity:Number.isFinite(Number(p.radius))?Math.max(0,Math.min(2000,Number(p.radius))):0;
  const delta=radius/111195,lonDelta=delta/Math.max(.001,Math.cos(lat*Math.PI/180));
  const candidates=Number.isFinite(radius)?spatialStops(c,{south:lat-delta,north:lat+delta,west:lon-lonDelta,east:lon+lonDelta}):stopIndex(c).all;
  return candidates.filter(s=>!p.line||((c.byStop[s.id]||[]).some(([t])=>c.trips[t]?.[0]===p.line)||(c.routeOnlyStops?.[s.id]||[]).some(r=>r.lineId===p.line))).map(s=>[distance(s,{lat,lon}),s]).filter(x=>x[0]<=radius).sort((a,b)=>a[0]-b[0]).slice(0,limit).map(x=>x[1]);
 }
 if(path==='/stops')return spatialStops(c,p).filter(s=>inside(s,p)&&(!p.line||(c.byStop[s.id]||[]).some(([t])=>c.trips[t]?.[0]===p.line)||(c.routeOnlyStops?.[s.id]||[]).some(r=>r.lineId===p.line))).sort((a,b)=>a.id.localeCompare(b.id)).slice(0,3000);
 if(path==='/catalog')return {lines:Object.keys(c.lines).length,stops:Object.keys(c.stops).length,trips:Object.keys(c.trips).length,shapes:Object.keys(c.shapes).length};
 const stop=/^\/stops\/([^/]+)$/.exec(path);if(stop){const id=decodeURIComponent(stop[1]);if(!c.stops[id])throw Error('Ponto não encontrado');return {stop:c.stops[id],lines:stopLines(c,id)};}
 const route=/^\/lines\/([^/]+)\/route$/.exec(path);if(route){
  const id=decodeURIComponent(route[1]),withStops=p.withStops===true||p.withStops==='true',seen=new Set();
  if(c.lines[id]?.scheduleAvailable===false)return (c.routeOnlyPaths?.[id]||[]).map(t=>({destination:t.destination,direction:t.direction,points:c.shapes[t.shape]||[],...(withStops?{stops:Object.entries(c.routeOnlyStops||{}).filter(([,links])=>links.some(l=>l.lineId===id&&l.shape===t.shape&&String(l.direction)===String(t.direction)&&l.destination===t.destination)).map(([sid])=>c.stops[sid]).filter(Boolean)}:{})}));
  const trips=Object.entries(c.trips).filter(([,t])=>t[0]===id);
  if(!withStops)return trips.map(([,t])=>t).filter(t=>{const k=JSON.stringify([t[1],t[2],t[3]]);if(seen.has(k))return false;seen.add(k);return true;}).map(t=>({destination:t[1],direction:t[2],points:c.shapes[t[3]]||[]}));
  const calls=new Map(trips.map(([tid])=>[tid,[]]));
  for(const [sid,entries] of Object.entries(c.byStop))for(const [tid,offset,sequence] of entries)if(calls.has(tid)&&c.stops[sid])calls.get(tid).push({sid,sequence:sequence??offset});
  const result=[];
  for(const [tid,t] of trips){const ids=calls.get(tid).sort((a,b)=>a.sequence-b.sequence).map(x=>x.sid);const key=JSON.stringify([t[1],t[2],t[3],ids]);if(seen.has(key))continue;seen.add(key);result.push({destination:t[1],direction:t[2],points:c.shapes[t[3]]||[],stops:ids.map(sid=>c.stops[sid])});}
  return result;
 }
 throw Error('Consulta local desconhecida');
}
export {inside};
