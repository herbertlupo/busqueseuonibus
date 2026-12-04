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
