// Bounded parallelism keeps public regional services from being flooded.
export async function boundedMap(items,limit,fn){
 const out=new Array(items.length);let next=0;
 await Promise.all(Array.from({length:Math.min(items.length,Math.max(1,limit))},async()=>{while(next<items.length){const i=next++;out[i]=await fn(items[i],i);}}));return out;
}
export function vehicleMotion(old,v,now=Date.now()){
 if(!old||!v||!Number.isFinite(v.lat)||!Number.isFinite(v.lon)||!Number.isFinite(old.lat)||!Number.isFinite(old.lon))return {};
 const t=Date.parse(v.capturedAt),dt=(t-Date.parse(old.capturedAt))/1000;
 if(!Number.isFinite(t)||t>now+15000||now-t>90000||dt<10||dt>180)return {};
 const rad=Math.PI/180,dy=(v.lat-old.lat)*111195,dx=(v.lon-old.lon)*111195*Math.cos((v.lat+old.lat)/2*rad),m=Math.hypot(dx,dy),speed=m/dt*3.6;
 if(m<15||speed>100)return {};
 return {heading:(Math.atan2(dx,dy)/rad+360)%360,speedKmh:Math.round(speed)};
}
export function departureAdvice(etaAt,walkMinutes,now=Date.now(),margin=2){
 const t=typeof etaAt==='number'?etaAt:Date.parse(etaAt);
 if(!Number.isFinite(t)||!Number.isFinite(walkMinutes)||walkMinutes<0||walkMinutes>60||t<now||t>now+3600000)return null;
 return {leaveAt:Math.max(now,t-(walkMinutes+margin)*60000),minutes:Math.max(0,Math.ceil((t-now)/60000-walkMinutes-margin))};
}

export function confirmedDeviation(previous,current,now=Date.now()){
 if(!previous||!current||previous.insideRoute!==false||current.insideRoute!==false||previous.routeId!==current.routeId||!Number.isSafeInteger(current.routeId))return false;
 const a=Date.parse(previous.capturedAt),b=Date.parse(current.capturedAt);
 return Number.isFinite(a)&&Number.isFinite(b)&&b-a>=10000&&b-a<=90000&&b<=now+15000&&now-b<=90000;
}
export function routineDue(r,now=Date.now()){
 if(!r||!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time||''))return false;
 const date=new Date(now-10800000),weekday=date.getUTCDay(),[h,m]=r.time.split(':').map(Number);
 if(r.days==='weekdays'&&(weekday===0||weekday===6)||r.days==='weekends'&&weekday!==0&&weekday!==6)return false;
 const minute=date.getUTCHours()*60+date.getUTCMinutes(),delta=Math.abs(minute-h*60-m);
 return Math.min(delta,1440-delta)<=90;
}
export function connectionRisk(plannedAt,readyAt,nextAt){
 if(![plannedAt,readyAt,nextAt].every(Number.isFinite)||nextAt<readyAt)return null;
 return readyAt>plannedAt||nextAt-plannedAt>=300000?{delayMinutes:Math.max(0,Math.ceil((nextAt-plannedAt)/60000))}:null;
}

export function limitedRequester(http,limit=3){
 let active=0;const queue=[];
 const next=()=>{while(active<limit&&queue.length){const {args,resolve,reject}=queue.shift();active++;
  Promise.resolve().then(()=>http.request(args)).then(resolve,reject).finally(()=>{active--;next();});}};
 return {request:args=>new Promise((resolve,reject)=>{queue.push({args,resolve,reject});next();})};
}
