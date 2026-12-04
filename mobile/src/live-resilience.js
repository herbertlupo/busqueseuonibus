// Transport policies are independent from the official arrival/GTFS matching rules.
export const endpointOf=path=>path.split('?')[0];
export function ttlFor(path){return path.startsWith('/Posicao')?15000:path.startsWith('/Previsao')?30000:21600000;}
export function httpReason(status){return ({401:'AUTH',403:'FORBIDDEN',404:'NOT_FOUND',429:'RATE_LIMITED'})[status]||(status>=500&&status<=599?'SERVER_ERROR':'HTTP_ERROR');}
export const failure=(reason,retryAfter=0)=>Object.assign(new Error(reason),{reason,retryAfter});
export function referenceAge(data,now){
 const h=/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(String(data?.hr??''));
 if(!h)return null;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const val=k=>Number(parts.find(p=>p.type===k)?.value);
 const delta=(val('hour')*3600+val('minute')*60+val('second'))-(+h[1]*3600+(+h[2])*60+ +(h[3]||0));
 return ((delta+43200+86400)%86400-43200)*1000;
}
export function createTransport({request,now=()=>Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),random=Math.random}){
 const circuits=new Map(),metrics=new Map();
 function metric(key){if(!metrics.has(key))metrics.set(key,{count:0,errors:0,cacheHits:0,staleHits:0,coalesced:0,latencies:[]});return metrics.get(key);}
 function snapshot(){const byEndpoint={};let total=0,errors=0;for(const [key,m] of metrics){const sorted=[...m.latencies].sort((a,b)=>a-b);const {latencies,...rest}=m;byEndpoint[key]={...rest,p95Ms:sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:null,sampleCount:sorted.length,circuitOpen:!!circuits.get(key)&&circuits.get(key).until>now()};total+=m.count;errors+=m.errors;}return {total,errors,byEndpoint};}
 async function send(path,method='GET'){
  const key=endpointOf(path),m=metric(key),c=circuits.get(key)||{failures:0,until:0,probe:false};circuits.set(key,c);
  if(c.until>now()||c.probe)throw failure('CIRCUIT_OPEN');
  const half=c.until>0;if(half)c.probe=true;
  try{
   for(let i=0;i<3;i++){
    const start=now();m.count++;
    let err;
    try{
     let r;try{r=await request(path,method);}catch{throw failure('NETWORK');}
     if(r.status===401||r.status===403){m.errors++;c.failures=0;c.until=0;return r;} // session renewal is handled once by the caller
     if(r.status!==200){
      const headers=r.headers||{},raw=Object.entries(headers).find(([k])=>k.toLowerCase()==='retry-after')?.[1];
      const delay=raw==null?0:/^\d+$/.test(String(raw))?Number(raw)*1000:Math.max(0,Date.parse(raw)-now())||0;
      throw failure(httpReason(r.status),delay);
     }
     c.failures=0;c.until=0;return r;
    }catch(e){err=e;m.errors++;}
    finally{m.latencies.push(Math.max(0,now()-start));if(m.latencies.length>200)m.latencies.shift();}
    if(!['NETWORK','RATE_LIMITED','SERVER_ERROR'].includes(err.reason))throw err;
    c.failures++;
    if(err.reason==='RATE_LIMITED'){c.until=now()+Math.max(60000,err.retryAfter);throw err;}
    if(c.failures>=5||half){c.until=now()+60000;throw err;}
    if(i===2)throw err;
    await sleep(300*2**i+Math.floor(random()*500));
   }
  }finally{c.probe=false;}
 }
 return {send,snapshot,cacheHit:path=>metric(endpointOf(path)).cacheHits++,staleHit:path=>metric(endpointOf(path)).staleHits++,coalesce:path=>metric(endpointOf(path)).coalesced++,reset:()=>circuits.clear()};
}
