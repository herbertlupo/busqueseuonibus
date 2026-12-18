import {distance} from './catalog.js';
export const REGIONAL_POLL_MS=5000;
export const REGIONAL_ETA_HOLD_MS=90000;
const MAX_GPS_AGE=90000, AT_STOP_METERS=15, DEFAULT_SPEED=15/3.6;
const normalizeDestination=v=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
export const regionalDirectionId=direction=>({ida:'0',volta:'1','0':'0','1':'1'})[direction]??null;
export function project(points,pos){
 let total=0,best=null;const candidates=[];
 for(let i=1;i<points.length;i++){
  const a={lat:points[i-1][0],lon:points[i-1][1]},b={lat:points[i][0],lon:points[i][1]},len=distance(a,b);
  if(!Number.isFinite(len)||len<1)continue;
  const k=Math.cos(pos.lat*Math.PI/180),dx=(b.lon-a.lon)*k,dy=b.lat-a.lat;
  const raw=((pos.lon-a.lon)*k*dx+(pos.lat-a.lat)*dy)/(dx*dx+dy*dy),t=Math.max(0,Math.min(1,raw));
  const p={error:distance(pos,{lat:a.lat+t*dy,lon:a.lon+t*(b.lon-a.lon)}),along:total+t*len,extension:Math.max(0,raw-1)*len};
  candidates.push(p);if(!best||p.error<best.error)best=p;total+=len;
 }
 if(!best||best.error>65||candidates.some(p=>p.error<best.error+12&&Math.abs(p.along-best.along)>150))return null;
 return {error:best.error,along:best.along,beyondEnd:best.along>=total-.1?best.extension:0};
}
// The catalog precomputes route-average speed from GTFS trip duration, not
// the timetable's departure clock. Older bundles use the SPTrans fallback.
const stopPathIndexes=new WeakMap();
function stopPaths(c,stopId,lineId){
 let index=stopPathIndexes.get(c);
 if(!index){index=new Map();stopPathIndexes.set(c,index);}
 const key=JSON.stringify([stopId,lineId]);
 if(index.has(key))return index.get(key);
 const stop=c.stops[stopId],paths=new Map();
 const add=(shape,destination,direction)=>{
  const id=JSON.stringify([shape,destination,String(direction)]);
  if(!paths.has(id)&&c.shapes[shape]?.length>1)paths.set(id,{shape,destination,direction:String(direction),stop:project(c.shapes[shape],stop)});
 };
 for(const [tid] of c.byStop[stopId]||[]){const t=c.trips[tid];if(t?.[0]===lineId)add(t[3],t[1],t[2]);}
 for(const p of c.routeOnlyStops?.[stopId]||[])if(p.lineId===lineId)add(p.shape,p.destination,p.direction);
 // Consider all routes of the same line when deciding if the bus serves this stop:
 // a branch that bypasses it or has already passed it must not be selected instead.
 if(paths.size)for(const p of directionIndex(c).get(lineId)?.values()||[]){const id=JSON.stringify([p.shape,p.destination,p.direction]);if(!paths.has(id)&&c.shapes[p.shape]?.length>1)paths.set(id,{...p,stop:null});}
 index.set(key,paths);while(index.size>256)index.delete(index.keys().next().value);
 return paths;
}
export function regionalEstimates(c,stopId,lineId,vehicles,previous,now,older=new Map()){
 const stop=c.stops[stopId],line=c.lines[lineId];if(!stop||line?.source!=='ARTESP')return [];
 const paths=stopPaths(c,stopId,lineId);if(!paths.size)return [];
 const rows=[];
 for(const v of vehicles){
  const key=v.prefix+':'+v.direction,old=previous.get(key),prior=older.get(key),stamp=Date.parse(v.capturedAt),age=now-stamp,dt=(stamp-Date.parse(old?.capturedAt))/1000;
  if(v.lastKnown||v.insideRoute===false||!Number.isFinite(age)||age< -15000||age>MAX_GPS_AGE||(regionalDirectionId(v.direction)===null&&v.direction!=='circular'))continue;
  const candidates=[],expected=regionalDirectionId(v.direction);
  for(const {shape,destination,direction,stop:s} of paths.values()){
   if(expected!==null&&direction!==expected)continue;
   const pts=c.shapes[shape],b=project(pts,v);if(!b)continue;
   const hasPrevious=old&&dt>=10&&dt<=180&&(!old.routeId||!v.routeId||old.routeId===v.routeId),a=hasPrevious?project(pts,old):null;
   const moved=a?b.along-a.along:null;
   // GPS jitter is tolerated; a reversal or teleport is not forward travel.
   const remaining=s?s.along-b.along-(b.beyondEnd||0):null;
   const error=b.error+(a?a.error*.6:hasPrevious?25:0);
   if(!s||remaining<0||a&&(moved< -25||moved/dt>25)){candidates.push({eligible:false,error,destination,direction,remaining});continue;}
   if(remaining>15000)continue;
   const calibrated=c.regionalShapeSpeeds?.[shape],reference=Number.isFinite(calibrated)&&calibrated>=2&&calibrated<=12?calibrated:DEFAULT_SPEED;
   let speed=reference,method='GPS_AVERAGE';
   if(a&&moved>=15&&moved/dt>=1){
    let measured=moved/dt;
    const priorDt=(Date.parse(old.capturedAt)-Date.parse(prior?.capturedAt))/1000;
    if(prior&&priorDt>=10&&priorDt<=180&&(!prior.routeId||!v.routeId||prior.routeId===v.routeId)){const q=project(pts,prior);if(q){const last=(a.along-q.along)/priorDt;if(last>=1&&last<=25)measured=.65*measured+.35*last;}}
    speed=Math.max(1,Math.min(12,.8*measured+.2*reference));method='GPS_MOVEMENT';
   }else if(a&&dt>=20&&Math.abs(moved)<15){speed=Math.max(1.5,reference*.65);method='GPS_STOPPED';}
   // In absence of a fresh fix at the stop, a timer must never announce "agora".
   const atStop=remaining<=AT_STOP_METERS&&age<=15000&&b.error<=25&&distance(stop,v)<=30;
   const seconds=atStop?0:Math.max(60,remaining/speed+(method==='GPS_STOPPED'?30:0)-Math.min(30,Math.max(0,age/1000)));
   if(seconds>3600)continue;
   candidates.push({eligible:true,seconds,speed,method,remaining,error,destination,shape,gtfsDirection:direction,direction,stopAlong:s.along,vehicleAlong:b.along,atStop});
  }
  candidates.sort((a,b)=>a.error-b.error);const best=candidates[0];
  if(!best?.eligible||candidates.some(x=>x!==best&&x.error<best.error+25&&(!x.eligible||Math.abs(x.remaining-best.remaining)>150||x.direction!==best.direction||normalizeDestination(x.destination)!==normalizeDestination(best.destination))))continue;
  rows.push({source:'ARTESP',estimated:true,estimateMethod:best.method,remainingMeters:Math.round(best.remaining),speedKmh:Math.round(best.speed*3.6),atStop:best.atStop,code:line.code,prefix:v.prefix,direction:v.direction,gtfsDirection:best.gtfsDirection,destination:best.destination,capturedAt:v.capturedAt,etaAt:new Date(now+best.seconds*1000).toISOString(),shape:best.shape,stopAlong:best.stopAlong,vehicleAlong:best.vehicleAlong,vehicle:{...v,catalogLineId:lineId,destination:best.destination}});
 }
 return rows.sort((a,b)=>Date.parse(a.etaAt)-Date.parse(b.etaAt));
}

export function retainRegionalEta(c,row,vehicles,now){
 const captured=Date.parse(row.capturedAt),target=Date.parse(row.etaAt);
 if(!Number.isFinite(captured)||!Number.isFinite(target)||now-captured>REGIONAL_ETA_HOLD_MS||captured>now+15000||target<=now||row.atStop)return null;
 // Any newer transmission which cannot be verified at this stop invalidates a held ETA.
 if(vehicles.some(v=>v.prefix===row.prefix&&Date.parse(v.capturedAt)>captured))return null;
 return {...row,vehicle:undefined,held:true};
}

export function smoothRegionalEta(row,previous,now){
 if(!previous||row.shape!==previous.shape||row.stopAlong!==previous.stopAlong||row.atStop||previous.atStop||row.estimateMethod!==previous.estimateMethod)return row;
 const stamp=Date.parse(row.capturedAt),oldStamp=Date.parse(previous.capturedAt),raw=Date.parse(row.etaAt),prior=Date.parse(previous.etaAt);
 if(![stamp,oldStamp,raw,prior].every(Number.isFinite)||stamp-oldStamp>REGIONAL_ETA_HOLD_MS||prior<=now)return row;
 if(stamp<oldStamp)return row;
 if(stamp===oldStamp){if(prior<=now)return row;const same={...previous};delete same.held;if(row.vehicle)same.vehicle=row.vehicle;return same;}
 const delta=raw-prior,large=Math.abs(delta)>240000,direction=Math.sign(delta);
 const count=large?(previous.etaTrend===direction?(previous.etaTrendCount||0)+1:1):0;
 if(large&&count<3)return {...row,etaAt:previous.etaAt,smoothed:true,etaTrend:direction,etaTrendCount:count};
 const adjustment=Math.max(-300000,Math.min(300000,delta*.35));
 const target=Math.max(now+1000,prior+adjustment);
 return {...row,etaAt:new Date(target).toISOString(),etaTrend:large?direction:0,etaTrendCount:count};
}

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
 const scored=eligible.map(p=>({destination:p.destination,match:c.shapes?.[p.shape]?.length>1?project(c.shapes[p.shape],v):null})).filter(p=>p.match).sort((a,b)=>a.match.error-b.match.error);
 const best=scored[0];if(best&&!scored.some(p=>p.destination!==best.destination&&p.match.error<best.match.error+30))return best.destination;
 return v.destination;
}
