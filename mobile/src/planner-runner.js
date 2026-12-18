// One calculation worker at a time, with a bounded lifetime. Older WebViews
// fall back to the existing synchronous planner without losing functionality.
export function createPlannerRunner(loadCatalog,compute,{workerFactory=()=>new Worker('./planner-worker.js'),timeout=90000}={}){
 let active=null,seq=0;
 return async(origin,dest,now,options)=>{
  const id=++seq;if(active){active.cancel();active=null;}
  try{
   const w=workerFactory();let timer;
   return await new Promise((resolve,reject)=>{
    const done=(fn,value)=>{clearTimeout(timer);w.terminate();if(active?.id===id)active=null;fn(value);};
    active={id,cancel:()=>done(reject,new Error('STALE'))};
    timer=setTimeout(()=>done(reject,new Error('TIMEOUT')),timeout);
    w.onmessage=e=>{if(e.data?.id!==id)return;e.data.error?done(reject,new Error('WORKER')):done(resolve,e.data.plans);};
    w.onerror=()=>done(reject,new Error('WORKER'));
    w.postMessage({id,origin,dest,now,options});
   });
  }catch(e){if(id!==seq||e.message==='STALE')return [];return compute(await loadCatalog(),origin,dest,now,options);}
 };
}
