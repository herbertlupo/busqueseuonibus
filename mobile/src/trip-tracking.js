import {Capacitor,registerPlugin} from '@capacitor/core';
import {Geolocation} from '@capacitor/geolocation';
import {withDeadline} from './location.js';
import {estimateTripEta,sameTrip,timingProfile} from './trip-eta.js';
import {renderTripEta} from './journey-view.js';
import {legacyPointFresh,isLegacyGooglePoint} from './legacy-address.js';
const Trip=registerPlugin('BsoTrip');
const available=()=>Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('BsoTrip');
const $=id=>document.getElementById(id);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function trackingPlan(p,now=Date.now()){
 const point=s=>{
  if(!Number.isFinite(s?.lat)||!Number.isFinite(s?.lon)||Math.abs(s.lat)>90||Math.abs(s.lon)>180)throw Error('Parada sem coordenadas.');
  return {name:String(s.name||'Parada').slice(0,240),lat:s.lat,lon:s.lon,...(isLegacyGooglePoint(s)?{provider:s.provider,googleFetchedAt:s.googleFetchedAt,googlePlaceId:s.googlePlaceId}:{})};
 };
 if(!legacyPointFresh(p?.origin,now)||!legacyPointFresh(p?.dest,now))throw Error('Local salvo expirou. Escolha o endereço novamente.');
 if(!Array.isArray(p?.legs)||p.legs.length<1||p.legs.length>3)throw Error('Trajeto inválido.');
 return {dest:point(p.dest),legs:p.legs.map((l,i)=>{
  if(!Array.isArray(l.stops)||l.stops.length<2||l.stops.length>600)throw Error('Paradas insuficientes para acompanhar a viagem.');
  const result={line:String(l.line||'Ônibus').slice(0,40),destination:String(l.destination||'').slice(0,240),source:String(l.source||'SPTrans').slice(0,40),stops:l.stops.map(point)};
  if(l.source==='ARTESP'&&l.regionalVerified===true&&!l.approximate&&['0','1'].includes(String(l.direction))){result.regionalVerified=true;result.direction=String(l.direction);}
  if(!l.approximate&&Array.isArray(l.points)&&l.points.length>=2&&l.points.length<=3000&&l.points.every(q=>Array.isArray(q)&&q.length>=2&&Number.isFinite(q[0])&&Number.isFinite(q[1])&&Math.abs(q[0])<=90&&Math.abs(q[1])<=180))result.points=l.points.map(q=>[Number(q[0].toFixed(6)),Number(q[1].toFixed(6))]);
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
// The ordered stop list already highlights the next stop; keep only actionable instructions.
export function tripStopInstruction(s,model){
 return s.phase==='riding'&&(s.gpsFresh??(s.synced||s.manualBoarded))&&s.remaining>1?'':model.instruction;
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
 const footer=$('activeTripFooter'),banner=$('activeTripBanner'),startButton=$('startTrip'),advance=$('tripInlineAdvance'),cancel=$('cancelTrip');
 const root=$('explore'),planKey='bso.activeJourneyMap.v1';
 let activePlan=null;let current=null,busy=false,polling=false,listKey='',watchId=null,watchPending=false,watchGeneration=0,lastPosition=null,fixPending=false,lastFixRequest=0;
 try{activePlan=JSON.parse(localStorage.getItem(planKey)||'null');if(!legacyPointFresh(activePlan?.origin)||!legacyPointFresh(activePlan?.dest)){activePlan=null;localStorage.removeItem(planKey);}}catch{}
 const activeView=()=>!!current?.active&&root.classList.contains('show-route')&&window.BSO_IS_ACTIVE_JOURNEY_MAP?.(current.plan)===true;
 let stopsExpanded=false,lastActive=null;
 const updateFooterHeight=()=>{const h=footer.hidden?0:Math.ceil(footer.getBoundingClientRect().height);const value=h+'px';if(document.documentElement.style.getPropertyValue('--trip-footer-height')!==value)document.documentElement.style.setProperty('--trip-footer-height',value);};
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(updateFooterHeight).observe(footer);
 const syncControls=()=>{
  const visible=activeView();
  if(!visible)stopsExpanded=false;
  const changed=root.classList.contains('trip-live-view')!==visible;
  root.classList.toggle('trip-live-view',visible);
  $('tripInlineProgress').hidden=!(visible&&stopsExpanded);
  const active=!!current?.active;
  footer.hidden=!active;banner.hidden=!active;
  document.body.classList.toggle('bso-trip-active',active);
  if(lastActive!==active){lastActive=active;window.dispatchEvent(new CustomEvent('bso:trip-active',{detail:{active}}));}
  banner.setAttribute('aria-expanded',String(visible&&stopsExpanded));
  $('activeTripChevron').textContent=visible&&stopsExpanded?'⌄':'⌃';
  startButton.hidden=!!current?.active||!root.classList.contains('show-route');
  if(changed)requestAnimationFrame(()=>window.BSO_RESIZE_TRIP_MAP?.());
  updateFooterHeight();
 };
 function focusTrip(){
  if(!current?.active)return;
  if(!activePlan||!sameTrip(activePlan,current.plan)){
   const p=current.plan;activePlan={...p,origin:p.legs[0].stops[0],legs:p.legs.map(l=>({...l,from:l.stops[0],to:l.stops.at(-1),approximate:!Array.isArray(l.points)||l.points.length<2}))};
  }
  if(!activeView())window.BSO_SHOW_TRIP?.(activePlan);
  syncControls();window.BSO_TRIP_PROGRESS?.(current);window.BSO_TRIP_FLEET?.(current);
  if(lastPosition&&validPassengerPosition(lastPosition))window.BSO_TRIP_LOCATION?.(lastPosition);
  window.BSO_FOCUS_PASSENGER?.();
 }
 function stopPassenger(){watchGeneration++;watchPending=false;fixPending=false;lastFixRequest=0;if(watchId!==null){Geolocation.clearWatch({id:watchId}).catch(()=>{});watchId=null;}lastPosition=null;window.BSO_TRIP_LOCATION?.(null);}
 function acceptPassenger(position,seq){
  if(seq!==watchGeneration||!current?.active||!validPassengerPosition(position)||lastPosition&&position.timestamp<=lastPosition.timestamp)return;
  lastPosition=position;window.BSO_TRIP_LOCATION?.(position);poll();
 }
 function requestPassengerFix(){
  if(fixPending||lastPosition&&validPassengerPosition(lastPosition)||Date.now()-lastFixRequest<12000||!current?.active)return;
  lastFixRequest=Date.now();fixPending=true;const seq=watchGeneration;
  Geolocation.getCurrentPosition({enableHighAccuracy:true,timeout:10000,maximumAge:0}).then(p=>acceptPassenger(p,seq)).catch(()=>{}).finally(()=>{if(seq===watchGeneration)fixPending=false;});
 }
 function watchPassenger(){
  if(!current?.active)return;
  if(watchId!==null||watchPending){requestPassengerFix();return;}
  watchPending=true;const seq=++watchGeneration;fixPending=false;
  Geolocation.watchPosition({enableHighAccuracy:true,timeout:10000,maximumAge:0,minimumUpdateInterval:1000},(position,error)=>{
   if(seq!==watchGeneration||!current?.active)return;
   if(error||!validPassengerPosition(position)){if(!lastPosition||!validPassengerPosition(lastPosition)){lastPosition=null;window.BSO_TRIP_LOCATION?.(null);}return;}
   acceptPassenger(position,seq);
  }).then(id=>{if(seq!==watchGeneration||!current?.active){Geolocation.clearWatch({id}).catch(()=>{});return;}watchId=id;watchPending=false;}).catch(()=>{if(seq===watchGeneration)watchPending=false;});
  requestPassengerFix();
 }
 const status=text=>{$('tripInlineMessage').textContent=text;};
 const setBusy=value=>{busy=value;startButton.disabled=value;advance.disabled=value;cancel.disabled=value;};
 function list(rows){
  const key=JSON.stringify(rows);if(key===listKey)return;listKey=key;
  const ol=$('tripInlineStops');ol.replaceChildren();
  for(const [i,p] of rows.entries()){
   const li=document.createElement('li');li.className=[p.passed?'passed':'',p.next?'next':'',p.target?'target':''].join(' ');
   const mark=document.createElement('span');mark.className='stop-status';mark.textContent=p.passed?'✓':p.target?'↓':String(i+1);
   const copy=document.createElement('span');copy.className='stop-copy';const name=document.createElement('strong');name.textContent=p.name;copy.append(name);
   if(p.label){const small=document.createElement('small');small.textContent=p.label;copy.append(small);}
   li.append(mark,copy);ol.append(li);
  }
 }
 function render(s){
  const previous=current;current=s;const model=tripPresentation(s);
  window.dispatchEvent(new CustomEvent('bso:trip-state',{detail:{state:s,plan:activePlan}}));
  const selected=getSelected();
  if(model&&sameTrip(selected,s.plan)&&$('explore')?.classList.contains('show-route'))renderTripEta($('journeyTopSummary'),estimateTripEta(s));
  window.BSO_TRIP_PROGRESS?.(s);
  window.BSO_TRIP_FLEET?.(s);
  syncControls();
  if(!model){
   if(previous?.active||watchId!==null||watchPending)stopPassenger();activePlan=null;listKey='';
   try{localStorage.removeItem(planKey);}catch{}
   if(previous?.active&&s?.message)$('tripMessage').textContent=s.message;
   return;
  }
  if(lastPosition&&!validPassengerPosition(lastPosition)){lastPosition=null;window.BSO_TRIP_LOCATION?.(null);}
  watchPassenger();
  $('activeTripLine').textContent=model.line.replace(/^Linha /,'');
  const remaining=$('activeTripRemaining');let waiting='Aguardando embarque';
  if(s.phase==='waiting'&&window.BSO_LIVE_NAVIGATION&&activePlan){const nav=window.BSO_LIVE_NAVIGATION,stage=nav.activeWalkingStage(activePlan,s);if(stage&&!nav.walkingProgress(stage,lastPosition).arrived)waiting=stage.kind==='transfer'?'Caminhando até a baldeação':'Caminhando até o ponto';}
  remaining.textContent=model.count||(s.phase==='waiting'?waiting:'');remaining.hidden=!remaining.textContent;
  const instruction=$('tripInlineInstruction');
  instruction.textContent=tripStopInstruction(s,model);
  instruction.hidden=!instruction.textContent;
  const summary=$('tripInlineCount');if(summary)summary.textContent=model.passedCount+' de '+model.total+' paradas percorridas';
  const bar=$('tripInlineBar');if(bar){bar.max=Math.max(1,model.total);bar.value=model.passedCount;}
  advance.textContent=model.action;advance.hidden=!model.action;status('');list(model.stops);
  if(activeView())$('tripMessage').textContent='';
  if(!previous?.active&&activeView())window.BSO_FOCUS_PASSENGER?.();
 }
 async function read(){return JSON.parse((await withDeadline(Trip.state(),3000)).json);}
 async function poll(){
  if(!available()||polling||busy||document.visibilityState!=='visible')return;
  polling=true;try{const s=await read();if(s.active&&(!legacyPointFresh(s.plan?.dest)||!legacyPointFresh(activePlan?.origin)||!legacyPointFresh(activePlan?.dest))){await Trip.cancel();render(await read());return;}render(s);}catch{if(current?.active)status('Não foi possível atualizar o acompanhamento.');}finally{polling=false;}
 }
 banner.onclick=()=>{if(!current?.active)return;if(!activeView()){focusTrip();stopsExpanded=true;}else stopsExpanded=!stopsExpanded;syncControls();poll();};
 $('closeTripStops').onclick=()=>{stopsExpanded=false;syncControls();banner.focus({preventScroll:true});};
 root.addEventListener('bso:pane',()=>{syncControls();});
 advance.onclick=async()=>{if(!current?.active||busy)return;setBusy(true);try{await Trip.advance({phase:current.phase,legIndex:current.legIndex});await sleep(250);render(await read());}catch(e){status(e.message||'Não foi possível atualizar a viagem.');}finally{setBusy(false);}};
 cancel.onclick=async()=>{if(!current?.active||busy||!window.confirm('Cancelar o acompanhamento desta viagem?'))return;setBusy(true);try{await Trip.cancel();await sleep(250);render(await read());}catch(e){const message=e.message||'Não foi possível cancelar a viagem.';status(message);window.alert(message);}finally{setBusy(false);}};
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){poll();}});
 window.addEventListener('focus',poll);if(available()){setInterval(poll,1000);poll();}
 async function start(p){
  if(busy)return;
  if(!available()){$('tripMessage').textContent=Capacitor.getPlatform()==='android'?'Instale o novo APK para acompanhar a viagem.':'Acompanhamento em segundo plano disponível inicialmente no Android.';return;}
  setBusy(true);
  try{
   const existing=await read();if(existing.active){render(existing);focusTrip();return;}
   activePlan=p;const plan=trackingPlan(p);
   let perms=await Geolocation.checkPermissions();
   if(perms.location!=='granted')perms=await Geolocation.requestPermissions();
   if(perms.location!=='granted')throw Error('Permita localização precisa nas configurações do celular.');
   if(!(await Trip.ensureNotifications()).allowed)throw Error('Permita notificações para receber os avisos de desembarque.');
   $('tripMessage').textContent='Iniciando acompanhamento…';
   await Trip.start({plan:JSON.stringify(plan),token:await getToken()});
   try{localStorage.setItem(planKey,JSON.stringify(p));}catch{}
   for(let i=0;i<20;i++){await sleep(300);const s=await read();if(s.active){render(s);focusTrip();return;}}
   throw Error('Não foi possível confirmar o início da viagem. Confira o GPS e as permissões.');
  }catch(e){$('tripMessage').textContent=e.message||'Não foi possível iniciar a viagem.';}finally{setBusy(false);}
 }
 return {start,isActive:()=>!!current?.active};
}
