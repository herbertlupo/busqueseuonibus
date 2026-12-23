'use strict';
function gpsTimestamp(value, now=Date.now()) {
  if (typeof value !== 'string' || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp <= now + 15000 ? timestamp : null;
}

function referenceTimestamp(value, now=Date.now()) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(String(value ?? ''));
  if (!match) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const minutes = Number(parts.find(p=>p.type==='hour').value)*60 + Number(parts.find(p=>p.type==='minute').value);
  let delta = minutes - (Number(match[1])*60 + Number(match[2]));
  if (delta < -720) delta += 1440;
  if (delta > 720) delta -= 1440;
  if (delta < -1) return null;
  return Math.min(now, Math.floor(now/60000)*60000 - delta*60000);
}

function freshness(timestamp, now=Date.now(), thresholds=[60,180]) {
  if (!Number.isFinite(timestamp)) return {state:'warn',age:null,label:'Horário não informado'};
  const age = Math.max(0,Math.floor((now-timestamp)/1000));
  return age <= thresholds[0] ? {state:'ok',age,label:'Atualizado'}
    : age <= thresholds[1] ? {state:'warn',age,label:'Atualização lenta'}
    : {state:'bad',age,label:'Desatualizado'};
}

function ageLabel(seconds) {
  if (seconds === null) return 'horário desconhecido';
  if (seconds < 60) return seconds + ' s atrás';
  if (seconds < 3600) return Math.floor(seconds/60)+' min '+seconds%60+' s atrás';
  return Math.floor(seconds/3600)+' h '+Math.floor(seconds%3600/60)+' min atrás';
}

function clockMinutes(value) {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(String(value ?? '').trim());
  return m ? Number(m[1])*60+Number(m[2]) : null;
}

function arrivalTimestamp(reference, arrival, referenceAt) {
  const r = clockMinutes(reference), a = clockMinutes(arrival);
  if (r === null || a === null || !Number.isFinite(referenceAt)) return null;
  let delta = a-r;
  if (delta < -720) delta += 1440;
  if (delta > 720) delta -= 1440;
  return Math.floor(referenceAt/60000)*60000+delta*60000;
}

function predictionInfo(referenceAt, capturedAt, failed=false, now=Date.now()) {
  const gps = gpsTimestamp(capturedAt,now);
  const timestamps=[referenceAt,gps].filter(Number.isFinite);
  const info=freshness(timestamps.length ? Math.min(...timestamps) : null, now, [90,180]);
  if (info.state==='bad') return {...info,label:'Dados antigos'};
  if (failed) return {...info,state:'warn',label:'Última previsão disponível'};
  if (!Number.isFinite(referenceAt) || gps === null) return {...info,state:'warn',label:'Atualização não confirmada'};
  return {...info,label:info.state==='ok'?'Tempo real':'Atualização lenta'};
}

function arrivalDisplay(target, info, now=Date.now()) {
  if (!Number.isFinite(target)) return {kind:'unknown',minutes:null};
  const delta=target-now;
  if (info.state==='bad') return {kind:'stale',minutes:null};
  if (delta < -60000) return {kind:'expired',minutes:null};
  if (info.state!=='ok' && delta <= 0) return {kind:'uncertain',minutes:null};
  return {kind:'countdown',minutes:Math.max(0,Math.ceil(delta/60000))};
}

function routeDestinationKey(value){
  return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
    .replace(/[^A-Z0-9]+/g,' ').trim().split(/\s+/).map(w=>({TERM:'TERMINAL',JD:'JARDIM',VL:'VILA',PQ:'PARQUE',EST:'ESTACAO',PR:'PRACA',PCA:'PRACA'}[w]||w)).join(' ');
}
function arrivalRoutePaths(paths,arrival){
  const key=routeDestinationKey(arrival?.destination);
  if(!key||!Array.isArray(paths))return [];
  const matching=paths.filter(p=>routeDestinationKey(p.destination)===key&&Array.isArray(p.points)&&p.points.length>=2&&p.points.every(pt=>Array.isArray(pt)&&Number.isFinite(pt[0])&&Number.isFinite(pt[1])&&Math.abs(pt[0])<=90&&Math.abs(pt[1])<=180));
  if(new Set(matching.map(p=>String(p.direction))).size!==1)return [];
  const seen=new Set();
  return matching.filter(p=>{const shape=JSON.stringify([p.points,p.stops?.map(s=>s.id)||[]]);if(seen.has(shape))return false;seen.add(shape);return true;});
}
function arrivalItineraryPaths(paths,arrival,stop){
  const valid=arrivalRoutePaths(paths,arrival);
  if(!valid.length||!stop)return [];
  const exact=valid.filter(p=>(p.stops||[]).some(s=>String(s.id)===String(stop.id)));
  if(exact.length)return exact;
  if(!stop.official||!Number.isFinite(stop.lat)||!Number.isFinite(stop.lon))return [];
  const rad=Math.PI/180;
  const close=s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon)&&Math.hypot((s.lat-stop.lat)*111195,(s.lon-stop.lon)*111195*Math.cos(stop.lat*rad))<=60;
  return valid.filter(p=>(p.stops||[]).some(close));
}
// GTFS direction identifiers and Olho Vivo direction identifiers are different domains.
function selectedDirectionPaths(paths,line,stop){
  const wanted=line?.direction;
  const candidates=paths.filter(p=>wanted==null||String(p.direction)===String(wanted));
  if(!stop)return candidates;
  const key=routeDestinationKey(line.destination);
  const matching=candidates.filter(p=>!key||routeDestinationKey(p.destination)===key);
  const atStop=matching.filter(p=>(p.stops||[]).some(s=>String(s.id)===String(stop.id)));
  return atStop.length?atStop:matching;
}
// Scheduled times are tied to a catalog route and stop, not a vehicle prefix.
function scheduledArrivalLine(lines,arrival){
  if(!Array.isArray(lines)||arrival?.scheduled!==true)return null;
  const source=arrival.source||'SPTrans',direction=arrival.gtfsDirection??arrival.direction;
  const code=v=>String(v??'').trim().toUpperCase();
  const destination=routeDestinationKey(arrival.destination);
  if(!destination||direction==null)return null;
  const matches=lines.filter(l=>(l.source||'SPTrans')===source&&code(l.code)===code(arrival.code)&&
    (!arrival.catalogLineId||String(l.id)===String(arrival.catalogLineId))&&String(l.direction)===String(direction)&&
    routeDestinationKey(l.destination)===destination);
  const unique=new Map(matches.map(l=>[String(l.id),l]));
  return unique.size===1?[...unique.values()][0]:null;
}
function vehicleMatchesSelectedLine(v,line){
  if(!line||!v)return false;
  const code=value=>String(value??'').trim().toUpperCase().replace(/\s+/g,'');
  return code(v.line)===code(line.code)&&(v.source||'SPTrans')===(line.source||'SPTrans');
}
// A physical vehicle keeps its identity across route and direction updates.
function canonicalVehiclePrefix(value,source='SPTrans'){
  const prefix=String(value??'').trim();
  return String(source||'SPTrans').trim().toUpperCase()==='SPTRANS'?prefix.replace(/^0+(?=\d+$)/,''):prefix;
}
function vehicleIdentity(v){
  const prefix=canonicalVehiclePrefix(v?.prefix,v?.source);
  return prefix?JSON.stringify([String(v.source||'SPTrans').trim().toUpperCase(),prefix]):null;
}
function uniqueVehicles(rows,now=Date.now()){
  const result=new Map();
  for(const v of rows||[]){
    const key=vehicleIdentity(v);
    if(!key||!Number.isFinite(v.lat)||!Number.isFinite(v.lon)||Math.abs(v.lat)>90||Math.abs(v.lon)>180)continue;
    const old=result.get(key),stamp=gpsTimestamp(v.capturedAt,now)??-Infinity,previous=gpsTimestamp(old?.capturedAt,now)??-Infinity;
    if(!old||stamp>previous||(stamp===previous&&old.lastKnown&&!v.lastKnown))result.set(key,v);
  }
  return [...result.values()];
}
// Exact co-location is not identity: it only controls icon layout.
function vehiclePositionGroups(rows){
  const groups=new Map();
  for(const v of rows||[]){
    if(!Number.isFinite(v.lat)||!Number.isFinite(v.lon))continue;
    const key=v.lat.toFixed(6)+','+v.lon.toFixed(6);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(v);
  }
  return [...groups.values()];
}
// Display offsets in pixels only; the marker's LatLng always remains the received GPS.
function vehicleDisplayOffset(index,count){
  if(count<2)return [0,0];
  if(count===2)return [index===0?-21:21,0];
  const radius=Math.max(26,Math.ceil(42/(2*Math.sin(Math.PI/count))));
  const angle=2*Math.PI*index/count-Math.PI/2;
  return [Math.round(radius*Math.cos(angle)),Math.round(radius*Math.sin(angle))];
}
function arrivalIdentity(v){
  if(v.scheduled===true||!vehicleIdentity(v))return JSON.stringify(['scheduled',v.source||'SPTrans',v.catalogLineId||v.code,v.direction,v.destination,v.etaAt||v.time]);
  return vehicleIdentity(v);
}
function preferArrival(next,old,now=Date.now()){
  if(!old)return true;
  const a=Date.parse(next.capturedAt),b=Date.parse(old.capturedAt);
  if((next.source||'SPTrans')==='SPTrans'&&!next.scheduled&&!old.scheduled){
    const fresh=(row,t)=>!row.stale&&Number.isFinite(t)&&t<=now+15000&&now-t<=150000;
    if(fresh(next,a)!==fresh(old,b))return fresh(next,a);
  }
  const changed=String(next.code)!==String(old.code)||String(next.direction)!==String(old.direction);
  if(changed&&Number.isFinite(a)&&Number.isFinite(b)&&a!==b)return a>b;
  if(Boolean(old.stale)!==Boolean(next.stale))return !next.stale;
  if(Boolean(old.estimated)!==Boolean(next.estimated))return !next.estimated;
  if(Number.isFinite(a)&&Number.isFinite(b)&&a!==b)return a>b;
  const target=r=>r.source==='ARTESP'||r.estimated||r.scheduled?Date.parse(r.etaAt):arrivalTimestamp(r.reference,r.time,r.referenceAt);
  return Number.isFinite(target(next))&&(!Number.isFinite(target(old))||target(next)<target(old));
}
function uniqueArrivals(rows){
  const out=new Map();for(const row of rows||[]){const k=arrivalIdentity(row);if(preferArrival(row,out.get(k)))out.set(k,row);}return [...out.values()];
}
// Keep the two sources mutually exclusive at the selected stop, even
// if the official and inferred rows use different route/direction IDs.
function reconcileArrivalRows(rows,now=Date.now()){
  const service=v=>String(v.code??'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const city=v=>String(v.source||'SPTrans').trim().toUpperCase()==='SPTRANS'&&!v.scheduled;
  const real=v=>(typeof v.prefix==='string'||typeof v.prefix==='number'&&Number.isSafeInteger(v.prefix)&&v.prefix>0)&&/^[1-9]\d*$/.test(canonicalVehiclePrefix(v.prefix,v.source));
  const fresh=v=>!v.stale&&gpsTimestamp(v.capturedAt,now)!==null&&now-Date.parse(v.capturedAt)<=150000;
  const official=v=>{
    if(v.estimated||!real(v)||!fresh(v))return false;
    const at=v.referenceAt??referenceTimestamp(v.reference,now),target=arrivalTimestamp(v.reference,v.time,at);
    return Number.isFinite(at)&&at<=now+60000&&now-at<=180000&&Number.isFinite(target)&&target>=now-60000;
  };
  const input=(rows||[]).filter(v=>!city(v)||real(v)),covered=new Set(),estimates=new Set();
  for(const v of input)if(city(v)){
    if(official(v))covered.add(service(v));
    if(v.estimated&&fresh(v))estimates.add(service(v));
  }
  return uniqueArrivals(input.filter(v=>!city(v)||(covered.has(service(v))?official(v):estimates.has(service(v))?v.estimated&&fresh(v):true)));
}
// Keep every distinct bus selectable, but do not repeat the route heading.
function groupArrivalRows(rows){
  const groups=[],byLine=new Map();
  for(const row of rows){
    const v=row.v,source=v.source||'SPTrans';
    if(row.scheduled||source!=='SPTrans'||row.display.kind!=='countdown'||!vehicleIdentity(v)||!routeDestinationKey(v.destination)){
      groups.push([row]);continue;
    }
    // Direction codes of the raw fleet and stop forecast can disagree.
    // A heading at this stop is the public line code and destination.
    // The individual vehicle's original direction stays on its action.
    const key=JSON.stringify([String(v.code).trim().toUpperCase().replace(/[^A-Z0-9]/g,''),routeDestinationKey(v.destination)]);
    let group=byLine.get(key);
    if(!group){group=[];byLine.set(key,group);groups.push(group);}
    group.push(row);
  }
  return groups;
}
function validLinePaths(paths){
  const seen=new Set();
  return (paths||[]).filter(p=>{
    if(!Array.isArray(p.points)||p.points.length<2||!p.points.every(pt=>Array.isArray(pt)&&Number.isFinite(pt[0])&&Number.isFinite(pt[1])&&Math.abs(pt[0])<=90&&Math.abs(pt[1])<=180))return false;
    const key=JSON.stringify([p.direction,p.points,p.stops?.map(s=>s.id)||[]]);if(seen.has(key))return false;seen.add(key);return true;
  });
}
function catalogVehicleLine(lines,v){
  const matches=(lines||[]).filter(l=>vehicleMatchesSelectedLine(v,l));
  if(v.catalogLineId){const exact=matches.find(l=>String(l.id)===String(v.catalogLineId));if(exact)return exact;}
  return matches.length===1?matches[0]:null;
}
// Project onto ordered GTFS segments, rejecting ambiguous crossings and off-route GPS.
function approachProjection(points,pos,maxError=65){
  if(!Number.isFinite(pos?.lat)||!Number.isFinite(pos?.lon))return null;
  const scale=111195,k=Math.cos(pos.lat*Math.PI/180),candidates=[];
  let along=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dx=(b[1]-a[1])*k*scale,dy=(b[0]-a[0])*scale,len=Math.hypot(dx,dy);
    if(len<.01)continue;
    const x=(pos.lon-a[1])*k*scale,y=(pos.lat-a[0])*scale,t=Math.max(0,Math.min(1,(x*dx+y*dy)/(len*len)));
    candidates.push({along:along+t*len,error:Math.hypot(x-t*dx,y-t*dy),index:i,point:[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]});
    along+=len;
  }
  candidates.sort((a,b)=>a.error-b.error);
  const best=candidates[0];
  return !best||best.error>maxError||candidates.some(p=>p.error<best.error+12&&Math.abs(p.along-best.along)>150)?null:best;
}
function approachPaths(paths,stop){
  const seen=new Set(),out=[];
  for(const p of paths||[]){
    const key=JSON.stringify(p.points);if(seen.has(key))continue;seen.add(key);
    const end=approachProjection(p.points,stop,75);if(end)out.push({points:p.points,end});
  }
  return out;
}
function approachingVehicle(target,v,paths,now=Date.now()){
  if(!target||!v||!vehicleMatchesSelectedLine(v,{code:target.code,source:target.source})||v.direction==null||target.direction==null||String(v.direction)!==String(target.direction))return null;
  const stamp=gpsTimestamp(v.capturedAt,now),limit=v.source==='ARTESP'?90000:180000;
  if(stamp===null||now-stamp>limit||v.lastKnown||v.insideRoute===false)return null;
  const selected=canonicalVehiclePrefix(v.prefix,v.source)===canonicalVehiclePrefix(target.prefix,target.source);
  if(!selected&&routeDestinationKey(v.destination)&&routeDestinationKey(v.destination)!==routeDestinationKey(target.destination))return null;
  const matches=[];
  for(const p of paths||[]){
    const start=approachProjection(p.points,v);if(!start)continue;
    const distance=p.end.along-start.along;
    if(distance<0)continue;
    matches.push({distance,error:start.error+p.end.error,points:[start.point,...p.points.slice(start.index,p.end.index),p.end.point]});
  }
  matches.sort((a,b)=>a.error-b.error);
  const best=matches[0];
  if(!best||matches.some(p=>p.error<best.error+25&&Math.abs(p.distance-best.distance)>150))return null;
  return {...best,selected};
}
function matchesArrivalVehicle(a,v){
  return !!a&&!!v&&(!a.source||a.source===(v.source||'SPTrans'))&&a.prefix!=null&&String(a.prefix)!==''&&a.direction!=null&&v.direction!=null&&canonicalVehiclePrefix(a.prefix,a.source)===canonicalVehiclePrefix(v.prefix,v.source)&&String(a.code)===String(v.line)&&String(a.direction)===String(v.direction);
}
if (typeof module !== 'undefined' && module.exports) module.exports = { gpsTimestamp, referenceTimestamp, freshness, ageLabel, clockMinutes, arrivalTimestamp, predictionInfo, arrivalDisplay, arrivalRoutePaths, arrivalItineraryPaths, selectedDirectionPaths, scheduledArrivalLine, vehicleMatchesSelectedLine, matchesArrivalVehicle, vehicleIdentity, uniqueVehicles, validLinePaths, catalogVehicleLine, approachProjection, approachPaths, approachingVehicle, canonicalVehiclePrefix, vehiclePositionGroups, vehicleDisplayOffset, arrivalIdentity, preferArrival, uniqueArrivals, reconcileArrivalRows, groupArrivalRows };
