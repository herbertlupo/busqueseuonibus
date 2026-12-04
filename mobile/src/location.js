const code=e=>String(e?.code||'');
const denied=new Set(['1','OS-PLUG-GLOC-0003','OS-PLUG-GLOC-0008']);
const disabled=new Set(['OS-PLUG-GLOC-0007','OS-PLUG-GLOC-0009','OS-PLUG-GLOC-0017']);
const retryable=new Set(['BSO_GPS_TIMEOUT','2','3','OS-PLUG-GLOC-0002','OS-PLUG-GLOC-0010','OS-PLUG-GLOC-0014','OS-PLUG-GLOC-0015','OS-PLUG-GLOC-0016']);
const errorWithCode=(c)=>Object.assign(new Error(c),{code:c});
export function withDeadline(promise,ms,timeoutCode='BSO_GPS_TIMEOUT'){
 let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(errorWithCode(timeoutCode)),ms);})]).finally(()=>clearTimeout(timer));
}
export function locationMessage(e){
 const c=code(e);
 let msg=c==='BSO_MAP_RENDER'?'Localização obtida, mas não foi possível exibi-la no mapa.':c==='BSO_GPS_TIMEOUT'?'GPS não respondeu no tempo limite. Tente novamente.':c==='BSO_PERMISSION_TIMEOUT'?'A solicitação de permissão não respondeu. Tente novamente.':denied.has(c)?'Permissão de localização negada. Nas configurações do celular, permita localização durante o uso do aplicativo.':
 disabled.has(c)?'Localização do celular desativada. Ative o serviço de localização e tente novamente.':
 c==='3'||c==='OS-PLUG-GLOC-0010'?'GPS demorou para responder. Tente novamente em local aberto.':
 c==='OS-PLUG-GLOC-0018'?'Permissões ausentes no APK. Atualize o aplicativo nativo.':
 retryable.has(c)?'Não foi possível obter a posição. Confira o GPS, a conexão e a precisão de localização do celular.':
 'Não foi possível obter sua localização. Tente novamente.';
 return msg+(c?' ('+c+')':'');
}
export function createLocator(geo){
 let pending=null;
 async function acquire(){
  let p=await withDeadline(geo.checkPermissions(),5000,'BSO_PERMISSION_TIMEOUT');
  if(p.location!=='granted'&&p.coarseLocation!=='granted'){
   p=await withDeadline(geo.requestPermissions(),60000,'BSO_PERMISSION_TIMEOUT');
  }
  if(p.location!=='granted'&&p.coarseLocation!=='granted')throw errorWithCode('OS-PLUG-GLOC-0003');
  const precise=p.location==='granted';
  let position;
  try{
   position=await withDeadline(geo.getCurrentPosition({enableHighAccuracy:precise,timeout:10000,maximumAge:15000}),12000);
  }catch(e){
   if(!retryable.has(code(e)))throw e;
   position=await withDeadline(geo.getCurrentPosition({enableHighAccuracy:false,timeout:10000,maximumAge:30000}),12000);
  }
  const q=position?.coords;
  if(!Number.isFinite(q?.latitude)||!Number.isFinite(q?.longitude)||Math.abs(q.latitude)>90||Math.abs(q.longitude)>180||!Number.isFinite(q.accuracy)||q.accuracy<0)throw errorWithCode('OS-PLUG-GLOC-0002');
  return position;
 }
 return ()=>pending??=(acquire().finally(()=>{pending=null;}));
}
