import {Capacitor,registerPlugin} from '@capacitor/core';
import {Geolocation} from '@capacitor/geolocation';
import {withDeadline} from './location.js';
import {estimateTripEta,sameTrip,timingProfile} from './trip-eta.js';
import {renderTripEta} from './journey-view.js';
const Trip=registerPlugin('BsoTrip');
const available=()=>Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('BsoTrip');
const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function trackingPlan(p,now=Date.now()){
 const point=s=>{
  if(!Number.isFinite(s?.lat)||!Number.isFinite(s?.lon)||Math.abs(s.lat)>90||Math.abs(s.lon)>180)throw Error('Parada sem coordenadas.');
  return {name:String(s.name||'Parada').slice(0,240),lat:s.lat,lon:s.lon};
 };
 if(!Array.isArray(p?.legs)||p.legs.length<1||p.legs.length>3)throw Error('Trajeto inválido.');
 return {dest:point(p.dest),legs:p.legs.map((l,i)=>{
  if(!Array.isArray(l.stops)||l.stops.length<2||l.stops.length>600)throw Error('Paradas insuficientes para acompanhar a viagem.');
  const result={line:String(l.line||'Ônibus').slice(0,40),destination:String(l.destination||'').slice(0,240),source:String(l.source||'SPTrans').slice(0,40),stops:l.stops.map(point)};
  const profile=timingProfile(l);
  if(profile){
   const connection=i?(p.connections?.[i-1]||(i===1?p.transfer:null)):null;
   const nonnegative=n=>Number.isFinite(n)&&n>=0?n:0;
   result.timing={rideMinutes:profile.at(-1),stopMinutes:profile,waitMinutes:nonnegative(l.wait),connectionMinutes:connection?nonnegative(connection.minutes)+nonnegative(connection.buffer):0};
   if(i===0){result.timing.boardAt=Number.isFinite(l.boardAt)&&l.boardAt>=now?l.boardAt:now+(nonnegative(p.walkStartMinutes)+nonnegative(l.wait))*60000;}
  }
  return result;
 })};
}
export function tripPresentation(s){
 if(!s?.active)return null;
 const leg=s.plan?.legs?.[s.legIndex];if(!leg)return null;
 const phase=s.phase,stops=leg.stops,last=s.last;
 const gpsReady=s.gpsFresh??(s.synced||s.manualBoarded);
 const count=phase==='waiting'?'':phase==='riding'&&!gpsReady?'Acompanhamento pausado':phase==='walking'?'Última caminhada':phase==='alight'?'Seu ponto de desembarque':s.remaining+' '+(s.remaining===1?'parada restante':'paradas restantes');
 const instruction=phase==='waiting'?'Embarque em '+stops[0].name+'.':phase==='riding'&&!gpsReady?'GPS temporariamente indisponível.':phase==='walking'?'Caminhe até '+s.plan.dest.name+'.':phase==='alight'?'Desça em '+stops.at(-1).name+'.':s.remaining===1?'Desça no próximo ponto: '+stops.at(-1).name:'Próxima parada: '+stops[Math.min(last+1,stops.length-1)].name+'.';
 const action=phase==='waiting'?'Já embarquei':phase==='alight'?'Já desci':phase==='walking'?'Cheguei':'';
 return {line:'Linha '+leg.line+(leg.destination?' · '+leg.destination:''),count,instruction,action,passedCount:phase==='waiting'?0:Math.max(0,Math.min(last,stops.length-1)),total:stops.length-1,stops:phase==='walking'?[]:stops.map((p,i)=>{
  const passed=phase!=='waiting'&&i<=last&&i<stops.length-1,next=phase==='waiting'?i===0:phase==='riding'&&i===last+1,target=i===stops.length-1;
  return {name:p.name,passed,next,target,label:target?(phase==='alight'?'Seu desembarque · agora':'Seu desembarque'):next?(phase==='waiting'?'Embarque aqui':'Próxima parada estimada'):passed?'Já passou':i===0?'Embarque':''};
 })};
}
export async function prepareArrivalAlert(){if(!available())return false;try{return (await Trip.ensureNotifications()).allowed===true;}catch{return false;}}
export async function emitArrivalAlert(message){
 if(available())try{const r=await Trip.arrivalAlert({message:String(message).slice(0,240)});if(r?.delivered!==false)return;}catch{}
 if(document.visibilityState==='visible')navigator.vibrate?.([180,100,180]);
}
export async function nativeTripActive(){
 if(!available())return false;
 try{return JSON.parse((await withDeadline(Trip.state(),3000)).json).active===true;}catch{return false;}
}
export function validPassengerPosition(p,now=Date.now()){
 const q=p?.coords;
 return !!q&&[q.latitude,q.longitude,q.accuracy,p.timestamp].every(Number.isFinite)&&Math.abs(q.latitude)<=90&&Math.abs(q.longitude)<=180&&q.accuracy>=0&&q.accuracy<=150&&p.timestamp<=now+15000&&now-p.timestamp<=25000;
}
export function createTripTracking(getToken,getSelected=()=>null){
 const banner=$('activeTripBanner'),dialog=$('activeTripDialog'),startButton=$('startTrip'),advance=$('advanceTrip'),cancel=$('cancelTrip');
 let activePlan=null;let current=null,busy=false,polling=false,listKey='',autoOpen=false,watchId=null,watchPending=false,watchGeneration=0,lastPosition=null,focusNext=false;
 function stopPassenger(){watchGeneration++;watchPending=false;if(watchId!==null){Geolocation.clearWatch({id:watchId}).catch(()=>{});watchId=null;}lastPosition=null;window.BSO_TRIP_LOCATION?.(null);}
 function watchPassenger(){
  if(watchId!==null||watchPending||!current?.active)return;
  watchPending=true;const seq=++watchGeneration;
  Geolocation.watchPosition({enableHighAccuracy:true,timeout:10000,maximumAge:0,minimumUpdateInterval:1000},(position,error)=>{
   if(seq!==watchGeneration||!current?.active)return;
   if(error||!validPassengerPosition(position)){if(!lastPosition||!validPassengerPosition(lastPosition)){lastPosition=null;window.BSO_TRIP_LOCATION?.(null);}return;}
   lastPosition=position;window.BSO_TRIP_LOCATION?.(position,focusNext);focusNext=false;
  }).then(id=>{if(seq!==watchGeneration||!current?.active){Geolocation.clearWatch({id}).catch(()=>{});return;}watchId=id;watchPending=false;}).catch(()=>{if(seq===watchGeneration)watchPending=false;});
 }
 const status=text=>$('tripLiveMessage').textContent=text;
 const setBusy=value=>{busy=value;startButton.disabled=value;advance.disabled=value;cancel.disabled=value;if($('tripInlineAdvance'))$('tripInlineAdvance').disabled=value;};
 function list(rows){
  const key=JSON.stringify(rows);if(key===listKey)return;listKey=key;
  const ol=$('tripLiveStops'),inline=$('tripInlineStops');ol.replaceChildren();inline?.replaceChildren();
  for(const [i,p] of rows.entries()){
   const li=document.createElement('li');li.className=[p.passed?'passed':'',p.next?'next':'',p.target?'target':''].join(' ');
   const mark=document.createElement('span');mark.className='stop-status';mark.textContent=p.passed?'✓':p.target?'↓':String(i+1);
   const copy=document.createElement('span');copy.className='stop-copy';const name=document.createElement('strong');name.textContent=p.name;copy.append(name);
   if(p.label){const small=document.createElement('small');small.textContent=p.label;copy.append(small);}
   li.append(mark,copy);ol.append(li);if(inline)inline.append(li.cloneNode(true));
  }
 }
 function render(s){
  const previous=current;current=s;const model=tripPresentation(s);
  const selected=getSelected();
  if(model&&sameTrip(selected,s.plan)&&$('explore')?.classList.contains('show-route'))renderTripEta($('journeyTopSummary'),estimateTripEta(s));
  window.BSO_TRIP_PROGRESS?.(s);
  window.BSO_TRIP_FLEET?.(s);
  const inline=$('tripInlineProgress');if(inline)inline.hidden=!model;
  banner.hidden=!model;startButton.textContent=model?'Acompanhar viagem':'▶ Iniciar viagem';
  if(!model){
   if(previous?.active||watchId!==null||watchPending)stopPassenger();activePlan=null;
   if(previous?.active||dialog.open){dialog.close();if(s?.message)$('tripMessage').textContent=s.message;}
   return;
  }
  if(lastPosition&&!validPassengerPosition(lastPosition)){lastPosition=null;window.BSO_TRIP_LOCATION?.(null);}
  watchPassenger();
  $('activeTripText').textContent=[model.line,model.count].filter(Boolean).join(' · ');
  $('tripLiveLine').textContent=model.line;$('tripLiveCount').textContent=model.count;$('tripLiveCount').hidden=!model.count;
  $('tripLiveInstruction').textContent=model.instruction;$('tripLiveGps').textContent=s.gps||'Aguardando GPS';
  const inlineAdvance=$('tripInlineAdvance');if(inlineAdvance){inlineAdvance.hidden=!model.action;inlineAdvance.textContent=model.action;}
  const summary=$('tripInlineCount');if(summary)summary.textContent=model.passedCount+' de '+model.total+' paradas percorridas';
  const bar=$('tripInlineBar');if(bar){bar.max=Math.max(1,model.total);bar.value=model.passedCount;}
  advance.textContent=model.action;advance.hidden=!model.action;status([s.phase==='waiting'?'':s.phase==='riding'&&!s.synced&&s.gpsFresh?'Acompanhando pelo GPS do celular':s.syncStatus,s.vehicle?'Veículo '+s.vehicle:'',s.phase==='waiting'?'':s.message].filter(Boolean).join(' · '));list(model.stops);
  if(document.getElementById('explore')?.classList.contains('show-route'))$('tripMessage').textContent=s.phase==='waiting'?'':[model.count,model.instruction].filter(Boolean).join(' · ');
  if(autoOpen&&!dialog.open){autoOpen=false;dialog.showModal();}
 }
 async function read(){return JSON.parse((await withDeadline(Trip.state(),3000)).json);}
 async function poll(){
  if(!available()||polling||busy||document.visibilityState!=='visible')return;
  polling=true;try{render(await read());}catch{if(current?.active)status('Não foi possível atualizar o acompanhamento.');}finally{polling=false;}
 }
 banner.onclick=()=>{autoOpen=false;if(!dialog.open)dialog.showModal();poll();};
 $('closeTrip').onclick=()=>dialog.close();
 $('viewTripMap').onclick=()=>{dialog.close();focusNext=true;if(activePlan&&!document.getElementById('explore')?.classList.contains('show-route'))window.BSO_SHOW_TRIP?.(activePlan);window.BSO_TRIP_PROGRESS?.(current);window.BSO_FOCUS_PASSENGER?.();};
 advance.onclick=async()=>{if(!current?.active||busy)return;setBusy(true);try{await Trip.advance({phase:current.phase,legIndex:current.legIndex});await sleep(250);render(await read());}catch(e){status(e.message||'Não foi possível atualizar a viagem.');}finally{setBusy(false);}};
 if($('tripInlineAdvance'))$('tripInlineAdvance').onclick=()=>advance.click();
 cancel.onclick=async()=>{if(!current?.active||busy||!window.confirm('Cancelar o acompanhamento desta viagem?'))return;setBusy(true);try{await Trip.cancel();await sleep(250);render(await read());}catch(e){status(e.message||'Não foi possível cancelar a viagem.');}finally{setBusy(false);}};
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){poll();}});
 window.addEventListener('focus',poll);if(available()){setInterval(poll,1000);poll();}
 async function start(p){
  if(busy)return;
  if(!available()){$('tripMessage').textContent=Capacitor.getPlatform()==='android'?'Instale o novo APK para acompanhar a viagem.':'Acompanhamento em segundo plano disponível inicialmente no Android.';return;}
  setBusy(true);
  try{
   const existing=await read();if(existing.active){autoOpen=true;render(existing);return;}
   activePlan=p;const plan=trackingPlan(p);
   let perms=await Geolocation.checkPermissions();
   if(perms.location!=='granted')perms=await Geolocation.requestPermissions();
   if(perms.location!=='granted')throw Error('Permita localização precisa nas configurações do celular.');
   if(!(await Trip.ensureNotifications()).allowed)throw Error('Permita notificações para receber os avisos de desembarque.');
   $('tripMessage').textContent='Iniciando acompanhamento…';
   await Trip.start({plan:JSON.stringify(plan),token:await getToken()});
   for(let i=0;i<20;i++){await sleep(300);const s=await read();if(s.active){autoOpen=false;focusNext=true;render(s);window.BSO_FOCUS_PASSENGER?.();return;}}
   throw Error('Não foi possível confirmar o início da viagem. Confira o GPS e as permissões.');
  }catch(e){$('tripMessage').textContent=e.message||'Não foi possível iniciar a viagem.';}finally{setBusy(false);}
 }
 return {start};
}
