import {distance} from './catalog.js';
export const REGIONAL_POLL_MS=5000;
export const REGIONAL_ETA_HOLD_MS=120000;
// ARTESP catalog uses 0/1 for outbound/return. CCM uses ida/volta.
export const regionalDirectionId=direction=>({ida:'0',volta:'1','0':'0','1':'1'})[direction]??null;
// Project onto the verified shape; reject ambiguous intersections.
function project(points,pos){
 let total=0,best=null;const candidates=[];
 for(let i=1;i<points.length;i++){
  const a={lat:points[i-1][0],lon:points[i-1][1]},b={lat:points[i][0],lon:points[i][1]},len=distance(a,b);
  if(!Number.isFinite(len)||len<1)continue;
  const k=Math.cos(pos.lat*Math.PI/180),dx=(b.lon-a.lon)*k,dy=b.lat-a.lat;
  const t=Math.max(0,Math.min(1,((pos.lon-a.lon)*k*dx+(pos.lat-a.lat)*dy)/(dx*dx+dy*dy)));
  const p={error:distance(pos,{lat:a.lat+t*dy,lon:a.lon+t*(b.lon-a.lon)}),along:total+t*len};
  candidates.push(p);if(!best||p.error<best.error)best=p;total+=len;
 }
 return !best||best.error>65||candidates.some(p=>p.error<best.error+12&&Math.abs(p.along-best.along)>150)?null:best;
}
export function regionalEstimates(c,stopId,lineId,vehicles,previous,now){
 const stop=c.stops[stopId],line=c.lines[lineId];if(!stop||line?.source!=='ARTESP')return [];
 const paths=new Map();
 const add=(shape,destination,direction)=>{if(c.shapes[shape]?.length>1)paths.set(JSON.stringify([shape,destination,direction]),{shape,destination,direction:String(direction)});};
 for(const [tid] of c.byStop[stopId]||[]){const t=c.trips[tid];if(t?.[0]===lineId)add(t[3],t[1],t[2]);}
 for(const p of c.routeOnlyStops?.[stopId]||[])if(p.lineId===lineId)add(p.shape,p.destination,p.direction);
 const rows=[];
 for(const v of vehicles){
  const old=previous.get(v.prefix+':'+v.direction),stamp=Date.parse(v.capturedAt),age=(now-stamp)/1000,dt=(stamp-Date.parse(old?.capturedAt))/1000;
  if(v.lastKnown||!old||!Number.isFinite(age)||age< -15||age>90||!Number.isFinite(dt)||dt<10||dt>180)continue;
  const candidates=[];
  const expected=regionalDirectionId(v.direction);
  for(const {shape,destination,direction} of paths.values()){
   if(expected!==null&&direction!==expected)continue;
   const pts=c.shapes[shape],a=project(pts,old),b=project(pts,v),s=project(pts,stop);if(!a||!b||!s)continue;
   const speed=(b.along-a.along)/dt,remaining=s.along-b.along,seconds=remaining/speed;
   if(speed<1||speed>25||remaining<0||remaining>15000||seconds>3600||seconds<Math.max(0,age)-15)continue;
   candidates.push({seconds,error:a.error+b.error+s.error,destination,shape,gtfsDirection:direction,stopAlong:s.along,vehicleAlong:b.along});
  }
  candidates.sort((a,b)=>a.error-b.error);const best=candidates[0];
  if(!best||candidates.some(x=>(Math.abs(x.seconds-best.seconds)>60||x.destination!==best.destination)&&x.error<best.error+30))continue;
  rows.push({source:'ARTESP',estimated:true,code:line.code,prefix:v.prefix,direction:v.direction,gtfsDirection:best.gtfsDirection,destination:best.destination,capturedAt:v.capturedAt,etaAt:new Date(stamp+best.seconds*1000).toISOString(),shape:best.shape,stopAlong:best.stopAlong,vehicleAlong:best.vehicleAlong});
 }
 return rows.sort((a,b)=>Date.parse(a.etaAt)-Date.parse(b.etaAt));
}

// A short interruption must not reset the countdown to the timetable. Retain
// the last valid prediction, never its former GPS freshness. Discard if a
// newer unambiguous fix shows the vehicle past the stop or reversing course.
export function retainRegionalEta(c,row,vehicles,now){
 const captured=Date.parse(row.capturedAt),target=Date.parse(row.etaAt);
 if(!Number.isFinite(captured)||!Number.isFinite(target)||now-captured>REGIONAL_ETA_HOLD_MS||captured>now+15000||target<=now)return null;
 const v=vehicles.find(v=>v.prefix===row.prefix&&v.direction===row.direction&&!v.lastKnown);
 if(v&&Date.parse(v.capturedAt)>captured){
  const pts=c.shapes[row.shape];
  if(pts?.length>1){const p=project(pts,v);if(p&&(p.along>row.stopAlong+25||p.along<row.vehicleAlong-75))return null;}
 }
 return {...row,held:true};
}

// Stabilize absolute arrival timestamps per vehicle and stop. Repeated HTTP
// snapshots must not count as independent evidence. Small variations are
// filtered; a large sustained change requires three distinct GPS fixes.
export function smoothRegionalEta(row,previous,now){
 if(!previous||row.shape!==previous.shape||row.stopAlong!==previous.stopAlong)return row;
 const stamp=Date.parse(row.capturedAt),oldStamp=Date.parse(previous.capturedAt),raw=Date.parse(row.etaAt),prior=Date.parse(previous.etaAt);
 if(![stamp,oldStamp,raw,prior].every(Number.isFinite)||stamp-oldStamp>REGIONAL_ETA_HOLD_MS||prior<=now)return row;
 if(stamp<=oldStamp)return previous;
 const delta=raw-prior,large=Math.abs(delta)>240000,direction=Math.sign(delta);
 const count=large?(previous.etaTrend===direction?(previous.etaTrendCount||0)+1:1):0;
 if(large&&count<3)return {...row,etaAt:previous.etaAt,held:true,etaTrend:direction,etaTrendCount:count};
 const adjustment=Math.max(-300000,Math.min(300000,delta*.35));
 const target=Math.max(now+1000,prior+adjustment);
 return {...row,etaAt:new Date(target).toISOString(),etaTrend:large?direction:0,etaTrendCount:count};
}

// Derive destination labels from actual trip headsigns, never split a route
// title on hyphens (terminal names themselves may contain hyphens).
const directionIndexes=new WeakMap();
function directionIndex(c){
 if(directionIndexes.has(c))return directionIndexes.get(c);
 const index=new Map();
 const add=(id,direction,destination,shape)=>{if(c.lines[id]?.source!=='ARTESP'||typeof destination!=='string'||!destination.trim())return;const list=index.get(id)||new Map(),key=JSON.stringify([String(direction),destination,shape]);list.set(key,{direction:String(direction),destination,shape});index.set(id,list);};
 for(const t of Object.values(c.trips||{}))add(t[0],t[2],t[1],t[3]);
 for(const [id,paths] of Object.entries(c.routeOnlyPaths||{}))for(const p of paths)add(id,p.direction,p.destination,p.shape);
 directionIndexes.set(c,index);return index;
}
export function regionalVehicleDestination(c,lineId,v){
 const paths=[...(directionIndex(c).get(lineId)?.values()||[])],expected=regionalDirectionId(v.direction);
 const eligible=expected===null?v.direction==='circular'?paths:[]:paths.filter(p=>p.direction===expected);
 const destinations=[...new Set(eligible.map(p=>p.destination))];
 if(destinations.length===1)return destinations[0];
 // Only disambiguate distinct headsigns when the GPS fits one shape clearly.
 const scored=eligible.map(p=>({destination:p.destination,match:c.shapes?.[p.shape]?.length>1?project(c.shapes[p.shape],v):null})).filter(p=>p.match).sort((a,b)=>a.match.error-b.match.error);
 const best=scored[0];if(best&&!scored.some(p=>p.destination!==best.destination&&p.match.error<best.match.error+30))return best.destination;
 return v.destination; // Unknown destination: keep provider's Ida/Volta/Circular.
}
