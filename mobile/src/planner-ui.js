import {CapacitorHttp} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {locationMessage} from './location.js';
import {planTripsHybrid} from './planner.js';
import {createPlannerRunner} from './planner-runner.js';
import {routeMarkup,topSummary,journeyInspectionTarget} from './journey-view.js';
import {activeWalkingStage,walkingProgress,walkingText,passengerHeading,createPassengerCourse,createPassengerMotion,routeGuidance,busNavigation,cameraLeadPixels,cameraWorldOffset} from './journey-live-navigation.js';
import {stylePlan,createWalkingRouter,navigationStatus} from './journey-navigation.js';
import {sortJourneys} from './journey-sheet.js';
import {DEFAULT_GEOAPIFY_KEY,normalizeGeoKey,geoQuery,autocompleteQuery,geoResults} from './geoapify.js';
import {bindSuggestions} from './address-suggestions.js';
import {initGooglePlacesSearch,isGooglePoint,googlePointFresh} from './google-places-ui.js';
import {createAddressLookup,createAddressHistory,createLocalAddressIndex} from './address-cache.js';
import {departureAdvice,routineDue,connectionRisk} from './transit-enhancements.js';
import {estimateTripEta,timingProfile,sameTrip} from './trip-eta.js';
import {createTripTracking,prepareArrivalAlert,emitArrivalAlert} from './trip-tracking.js';
import {refinePlans,retimePlan,distinctOptions,liveBoarding} from './journey-timing.js';
const $=id=>document.getElementById(id);
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keyName='geoapify-key',favoriteKey='bso.itineraries.v1';
const endpointKey=p=>[Number(p.lat).toFixed(5),Number(p.lon).toFixed(5)];
const legKey=l=>[l.source||'SPTrans',l.line,l.direction??'',l.from?.id??endpointKey(l.from),l.to?.id??endpointKey(l.to)];
export const itineraryKey=p=>JSON.stringify([endpointKey(p.origin),endpointKey(p.dest),p.legs.map(legKey)]);
export function shortPlace(name){
 const clean=String(name||'').replace(/\s*,?\s*\d{5}-?\d{3}.*$/,'').trim();
 const address=clean.match(/^(.+?(?:,\s*|\s+)\d+[a-z]?)\s*(?:,|\s+[-–—]\s+|$)/i);
 return address?.[1]||clean.split(/,\s*|\s+[-–—]\s+/)[0]||name;
}
export function savedItinerary(p){
 const point=x=>({name:String(x.name||''),lat:x.lat,lon:x.lon,...(isGooglePoint(x)?{provider:x.provider,googlePlaceId:x.googlePlaceId,googleFetchedAt:x.googleFetchedAt}:{})});
 return {key:itineraryKey(p),origin:point(p.origin),dest:point(p.dest),lines:p.legs.map(l=>l.line).join(' → '),lineRefs:p.legs.map(l=>({code:l.line,source:l.source||'SPTrans'}))};
}
const validPoint=p=>p&&typeof p.name==='string'&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
const itineraryFresh=r=>googlePointFresh(r.origin)&&googlePointFresh(r.dest);
function readItineraries(){try{const rows=JSON.parse(localStorage.getItem(favoriteKey)||'[]');const fresh=Array.isArray(rows)?rows.filter(r=>r&&typeof r.key==='string'&&typeof r.lines==='string'&&validPoint(r.origin)&&validPoint(r.dest)&&itineraryFresh(r)).slice(0,30):[];if(Array.isArray(rows)&&fresh.length!==rows.length)localStorage.setItem(favoriteKey,JSON.stringify(fresh));return fresh;}catch{return [];}}
export function initPlanner(loadCatalog,getToken){
 const d=$('tripPlanner');if(!d)return;
 const form=$('tripForm'),msg=$('tripMessage'),results=$('tripResults');
 let origin=null,dest=null,request=0,plans=[],selected=null,calculatedAt=0,drawSeq=0,catalog=null,inspectedPlan=null;
 const runPlanner=createPlannerRunner(loadCatalog,planTripsHybrid);
 const walkingRouter=createWalkingRouter(CapacitorHttp),top=$('journeyTopSummary'),legend=$('journeyLegend');
 const root=$('explore'),controls=$('journeyControls'),panel=root.querySelector('.panel-scroll'),endpoints=$('journeyEndpoints');
 const tracking=createTripTracking(getToken,()=>selected);$('startTrip').onclick=()=>{if(selected)tracking.start(selected);};
 let favorites=readItineraries();
 const favoriteButton=document.createElement('button');favoriteButton.type='button';favoriteButton.className='journey-favorite-star';favoriteButton.id='journeyFavoriteStar';favoriteButton.hidden=true;top.append(favoriteButton);
 function drawTop(p){top.innerHTML=topSummary(p,calculatedAt);top.append(favoriteButton);syncFavoriteButton();syncSmartControls();}
 const smart=document.createElement('section');smart.className='smart-journey';smart.hidden=true;
 const leaveButton=document.createElement('button');leaveButton.type='button';leaveButton.className='btn ghost small';leaveButton.textContent='Avisar hora de sair';
 const leaveStatus=document.createElement('p');leaveStatus.className='muted';leaveStatus.setAttribute('role','status');
 const riskStatus=document.createElement('p');riskStatus.className='muted';riskStatus.setAttribute('role','status');
 const alternatives=document.createElement('button');alternatives.type='button';alternatives.className='btn ghost small';alternatives.textContent='Ver alternativas de conexão';alternatives.hidden=true;
 smart.append(leaveButton,leaveStatus,riskStatus,alternatives);top.after(smart);
 let departureWatch=null,lastTripState=null,smartBusy=false,connectionChecked=0,connectionTarget=null;
 function syncSmartControls(){
  const route=root.dataset.pane==='trip'&&root.classList.contains('show-route');
  smart.hidden=!route;const active=tracking.isActive();
  leaveButton.hidden=!selected||active;
  leaveButton.textContent=departureWatch?'Cancelar aviso de saída':'Avisar hora de sair';
  if(!active){riskStatus.textContent='';alternatives.hidden=true;connectionTarget=null;}
 }
 async function prediction(leg){
  if(!leg?.from?.id)return null;
  const regional=leg.source==='ARTESP';
  return window.BSO_MOBILE.api('/stops/'+encodeURIComponent(leg.from.id)+'/arrivals',regional?{allLines:true,...(leg.catalogLineId?{lineId:leg.catalogLineId}:{})}:{});
 }
 leaveButton.onclick=async()=>{
  if(departureWatch){departureWatch=null;leaveStatus.textContent='';syncSmartControls();return;}
  if(!selected||tracking.isActive())return;
  const plan=selected,walk=plan.walkStartMinutes;
  if(!Number.isFinite(walk)||walk>60){leaveStatus.textContent='Tempo de caminhada indisponível.';return;}
  try{await prepareArrivalAlert();}catch{}
  if(selected!==plan||tracking.isActive())return;
  departureWatch={plan,key:itineraryKey(plan),walk};leaveStatus.textContent='Aviso ativo enquanto o aplicativo estiver aberto.';syncSmartControls();refreshSmart();
 };
 window.addEventListener('bso:trip-state',e=>{lastTripState=e.detail;if(e.detail?.state?.active&&departureWatch){departureWatch=null;leaveStatus.textContent='';}syncSmartControls();});
 async function refreshSmart(){
  if(smartBusy||document.visibilityState==='hidden')return;smartBusy=true;
  try{
   if(departureWatch&&!tracking.isActive()){
    const watch=departureWatch,now=Date.now(),leg=watch.plan.legs[0];
    const data=await prediction(leg).catch(()=>null),freshNow=Date.now(),wait=liveBoarding(data,leg,freshNow,freshNow);
    if(watch!==departureWatch)return;
    if(wait===null){leaveStatus.textContent='Aguardando previsão GPS recente para avisar.';return;}
    const advice=departureAdvice(freshNow+wait*60000,watch.walk,freshNow);
    if(advice){leaveStatus.textContent=advice.minutes?'Hora de sair em '+advice.minutes+' min (estimativa).':'Hora de sair para o ponto.';
     if(!advice.minutes){departureWatch=null;syncSmartControls();await emitArrivalAlert('Hora de sair para pegar a linha '+leg.line+'. Confira a previsão.');}}
   }
   const state=lastTripState?.state,plan=lastTripState?.plan,now=Date.now();
   if(!state?.active||state.phase!=='riding'||state.gpsFresh===false||!plan?.legs||!sameTrip(plan,state.plan)||now-connectionChecked<30000)return;
   const i=state.legIndex,leg=plan.legs[i+1];if(!leg)return;
   connectionChecked=now;const eta=estimateTripEta(state,now);if(!eta)return;
   let later=0;for(let j=i+1;j<state.plan.legs.length;j++){const next=state.plan.legs[j],profile=timingProfile(next);if(!profile)return;later+=profile.at(-1)+(next.timing?.connectionMinutes||0)+(next.timing?.waitMinutes||0);}
   const ready=now+(Math.max(0,eta.minutes-later)+(state.plan.legs[i+1].timing?.connectionMinutes||0))*60000;
   const data=await prediction(leg).catch(()=>null);if(lastTripState?.state?.legIndex!==i||!lastTripState?.state?.active)return;
   const wait=liveBoarding(data,leg,ready,now);
   if(wait===null){riskStatus.textContent='Conexão: previsão ao vivo ainda indisponível.';alternatives.hidden=false;connectionTarget={origin:plan.legs[i].to,dest:plan.dest};return;}
   const risk=connectionRisk(leg.boardAt,ready,ready+wait*60000);
   riskStatus.textContent=risk?'Conexão pode atrasar '+risk.delayMinutes+' min. Confira alternativas.':'Conexão prevista em '+Math.ceil((ready+wait*60000-now)/60000)+' min.';
   alternatives.hidden=!risk;connectionTarget=risk?{origin:plan.legs[i].to,dest:plan.dest}:null;
  }finally{smartBusy=false;}
 }
 alternatives.onclick=()=>{
  const target=connectionTarget;if(!target?.origin||!target?.dest)return;
  assign('origin',target.origin);assign('dest',target.dest);calculate();
  // The native trip continues; alternatives are only suggestions until user ends it.
 };
 setInterval(()=>refreshSmart().catch(()=>{}),30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refreshSmart().catch(()=>{});});
 const routinePanel=document.createElement('section');routinePanel.className='routine-panel favorites';routinePanel.hidden=true;$('arrivalPane')?.prepend(routinePanel);
 function renderRoutine(){
  const due=favorites.filter(item=>routineDue(item.routine));routinePanel.replaceChildren();routinePanel.hidden=!due.length;
  if(!due.length)return;const h=document.createElement('h3');h.textContent='Seus trajetos de rotina';routinePanel.append(h);
  for(const item of due){const b=document.createElement('button');b.type='button';b.className='favorite-link';b.textContent=item.routine.time+' · '+shortPlace(item.dest.name);b.onclick=()=>openItinerary(item);routinePanel.append(b);}
 }
 setInterval(()=>{const fresh=favorites.filter(itineraryFresh);if(fresh.length!==favorites.length)saveItineraries(fresh);else renderRoutine();},60000);
 const favoriteArea=document.createElement('section');favoriteArea.className='favorites saved-trips';favoriteArea.hidden=true;$('favoritePane')?.insertBefore(favoriteArea,$('mapFavorites'));
 function syncFavoriteButton(){
  const saved=selected&&favorites.some(r=>r.key===itineraryKey(selected));
  favoriteButton.textContent=saved?'★':'☆';favoriteButton.setAttribute('aria-pressed',String(Boolean(saved)));const label=saved?'Remover itinerário dos favoritos':'Favoritar itinerário';favoriteButton.setAttribute('aria-label',label);favoriteButton.title=label;
 }
 function renderItineraries(){
  favoriteArea.replaceChildren();favoriteArea.hidden=!favorites.length;
  if(favorites.length){const title=document.createElement('h3');title.textContent='Trajetos';favoriteArea.append(title);}
  for(const item of favorites){
   const row=document.createElement('div');row.className='saved-row';
   const button=document.createElement('button');button.type='button';button.className='favorite-link';
   const symbol=document.createElement('span');symbol.className='saved-symbol';
   const routeIcon=document.querySelector('.main-nav [data-pane="trip"] svg');
   if(routeIcon)symbol.append(routeIcon.cloneNode(true));
   const name=document.createElement('span');name.className='saved-name';name.textContent=shortPlace(item.dest.name);
   const origin=document.createElement('small');origin.textContent='De '+shortPlace(item.origin.name).replace(/^Minha localização$/,'minha localização');name.append(origin);
   const lines=document.createElement('span');lines.className='saved-connections';
   for(const line of item.lines.split('→').map(x=>x.trim()).filter(Boolean)){
    if(lines.childElementCount)lines.append(' → ');
    const code=document.createElement('b');code.textContent=line;lines.append(code);
   }
   name.append(lines);button.append(symbol,name);
   button.setAttribute('aria-label',item.origin.name+' → '+item.dest.name+' · '+item.lines);
   button.onclick=()=>openItinerary(item);
   const remove=document.createElement('button');remove.type='button';remove.className='icon-btn saved-remove';remove.textContent='×';remove.setAttribute('aria-label','Remover trajeto para '+item.dest.name);remove.onclick=()=>saveItineraries(favorites.filter(r=>r.key!==item.key));
   row.append(button,remove);favoriteArea.append(row);
   const routine=document.createElement('details');routine.className='routine-setting';const summary=document.createElement('summary');summary.textContent=item.routine?'Rotina · '+item.routine.time:'Definir rotina';routine.append(summary);
   const hour=document.createElement('input');hour.type='time';hour.setAttribute('aria-label','Horário da rotina');hour.value=item.routine?.time||'07:00';
   const days=document.createElement('select');days.setAttribute('aria-label','Dias da rotina');for(const [value,label] of [['weekdays','Dias úteis'],['weekends','Fins de semana'],['all','Todos os dias']]){const opt=document.createElement('option');opt.value=value;opt.textContent=label;days.append(opt);}days.value=item.routine?.days||'weekdays';
   const save=document.createElement('button');save.type='button';save.className='btn ghost small';save.textContent='Salvar rotina';save.onclick=()=>{if(/^([01]\d|2[0-3]):[0-5]\d$/.test(hour.value))saveItineraries(favorites.map(r=>r.key===item.key?{...r,routine:{time:hour.value,days:days.value}}:r));};
   routine.append(hour,days,save);if(item.routine){const clear=document.createElement('button');clear.type='button';clear.className='btn ghost small';clear.textContent='Remover rotina';clear.onclick=()=>saveItineraries(favorites.map(r=>r.key===item.key?{...r,routine:null}:r));routine.append(clear);}favoriteArea.append(routine);
  }
  syncFavoriteButton();renderRoutine();window.BSO_REFRESH_FAVORITE_CONTROLS?.();
 }
 function saveItineraries(next){next=next.filter(itineraryFresh);try{localStorage.setItem(favoriteKey,JSON.stringify(next));}catch{status('Não foi possível salvar os itinerários neste aparelho.');return false;}favorites=next;renderItineraries();return true;}
 favoriteButton.onclick=()=>{
  if(!selected)return;const item=savedItinerary(selected);if(!itineraryFresh(item)){status('Pesquisa do Google expirou. Escolha o local novamente.');return;}const exists=favorites.some(r=>r.key===item.key);
  if(!exists&&favorites.length>=30){status('Limite de 30 itinerários favoritos.');return;}
  saveItineraries(exists?favorites.filter(r=>r.key!==item.key):[item,...favorites]);
 };
 window.BSO_ITINERARY_COUNT=()=>favorites.length;
 window.BSO_CLEAR_ITINERARIES=()=>saveItineraries([]);
 function openItinerary(item){
  if(!itineraryFresh(item)){saveItineraries(favorites.filter(r=>r.key!==item.key));status('Pesquisa do Google expirou. Escolha o local novamente.');return;}
  Object.values(tripSuggestions).forEach(x=>x.cancel());++request;
  assign('origin',item.origin);assign('dest',item.dest);
  calculate(item.key);
 }

 function syncPresentation(name=root.dataset.pane,route=root.classList.contains('show-route')){
  const active=name==='trip'&&route,options=name==='trip'&&!route&&plans.length>0;
  root.classList.toggle('trip-options',options);
  form.hidden=active||options;endpoints.hidden=!(active||options);controls.hidden=name!=='trip'||!plans.length;
  top.hidden=!active;legend.hidden=!active;$('startTrip').hidden=!active||tracking.isActive();favoriteButton.hidden=!active||!selected;syncFavoriteButton();$('journeyBack').hidden=!active;$('routeBack').hidden=!active;
  $('journeyControlsTitle').hidden=active;
  $('journeyControlsTitle').textContent=active?'':'Escolha seu trajeto';syncSmartControls();
  if(active||options){$('journeyOrigin').textContent=origin?.name||'';$('journeyDest').textContent=dest?.name||'';}
 }
 function clearResults(){inspectedPlan=null;$('returnToJourney').hidden=true;++drawSeq;plans=[];selected=null;results.replaceChildren();syncPresentation();}
 function showOptions(){
  ++drawSeq;selected=null;window.BSO_PANE('trip');syncPresentation();render();
  status('');panel.scrollTop=0;document.querySelector('#explore .workspace')?.scrollTo({top:0,behavior:'auto'});window.scrollTo({top:0,behavior:'auto'});
 }
 function edit(){++request;clearResults();status('');window.BSO_PANE('trip');form.hidden=false;panel.scrollTop=0;}
 $('journeyEdit').onclick=edit;$('journeyRefresh').onclick=()=>calculate();$('journeyBack').onclick=showOptions;$('routeBack').onclick=showOptions;
 $('tripSwap').onclick=()=>{Object.values(tripSuggestions).forEach(x=>x.cancel());++request;const a=origin,b=dest,at=$('originAddress').value,bt=$('destAddress').value;origin=b;dest=a;$('originAddress').value=bt;$('destAddress').value=at;$('originChoices').replaceChildren();$('destChoices').replaceChildren();$('showOriginMap').hidden=!origin;$('showDestMap').hidden=!dest;$('originAddress').dataset.provider=isGooglePoint(origin)?'Google Maps':'';$('destAddress').dataset.provider=isGooglePoint(dest)?'Google Maps':'';clearResults();status('');};
 root.addEventListener('bso:pane',e=>{const active=e.detail.name==='trip'&&e.detail.route;if(!active)++drawSeq;if(e.detail.name!=='trip')++request;syncPresentation(e.detail.name,e.detail.route);});
 function inspectPoint(p,key){
  if(selected!==p||!plans.includes(p))return;
  const target=journeyInspectionTarget(p,key);if(!target)return;
  if(target.stopId&&window.BSO_OPEN_JOURNEY_STOP?.(target.point))return;
  inspectedPlan=p;window.BSO_INSPECT_JOURNEY_POINT?.(target.point,target.stopId);
  $('returnToJourney').hidden=false;
 }
 $('returnToJourney').onclick=()=>{const p=inspectedPlan;if(!p||!plans.includes(p))return;inspectedPlan=null;$('returnToJourney').hidden=true;select(p);};
 root.addEventListener('bso:journey-point',e=>{if(selected)inspectPoint(selected,e.detail);});
 function bindCard(card,p,i,label){
  card.innerHTML=routeMarkup(p,i,calculatedAt,label);
  card.querySelector('.journey-select').onclick=()=>select(p);
  const b=document.createElement('button');b.type='button';b.className='btn ghost small journey-map-button';b.textContent='Escolher trajeto';b.onclick=()=>select(p);card.append(b);
  const alertBadge=document.createElement('p');alertBadge.className='bso-alert-badge';alertBadge.hidden=true;card.append(alertBadge);window.BSO_ALERT_REGISTER?.(alertBadge,p.legs,p.legs);
  card.querySelectorAll('[data-journey-inspect]').forEach(b=>b.onclick=()=>inspectPoint(p,b.dataset.journeyInspect));
  card.querySelectorAll('[data-journey-step]').forEach(step=>step.onclick=()=>{if(selected===p)window.BSO_FOCUS_STEP?.(step.dataset.journeyStep);});
 }
 async function firstPrediction(p){
  const l=p.legs[0];if(!['SPTrans','ARTESP'].includes(l.source)||!l.from?.id)return null;
  let timer;try{return await Promise.race([window.BSO_MOBILE.api('/stops/'+encodeURIComponent(l.from.id)+'/arrivals',l.source==='ARTESP'?{allLines:true}:{} ).catch(()=>null),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),8000);})]);}finally{clearTimeout(timer);}
 }
 function updateCard(p){
  const card=[...results.children].find(c=>c.plan===p);if(!card)return;
  bindCard(card,p,card.index,card.label);card.classList.add('selected');card.querySelector('.journey-select').setAttribute('aria-pressed','true');card.querySelector('details').open=true;
 }
 async function select(p){
  if(!plans.includes(p))return;inspectedPlan=null;$('returnToJourney').hidden=true;selected=p;if(departureWatch&&departureWatch.key!==itineraryKey(p)){departureWatch=null;leaveStatus.textContent='';}const seq=++drawSeq;
  results.querySelectorAll('.trip-option').forEach(card=>{const active=card.plan===p;card.classList.toggle('selected',active);card.querySelector('.journey-select').setAttribute('aria-pressed',String(active));card.querySelector('details').open=active;});
  syncFavoriteButton();$('journeyOrigin').textContent=p.origin.name;$('journeyDest').textContent=p.dest.name;drawTop(p);
  if(typeof window.BSO_SHOW_TRIP!=='function'){status('Mapa indisponível. Abra novamente o aplicativo.');return;}
  try{
   window.BSO_SHOW_TRIP(p);status(navigationStatus(p));
   if(p.walkRoutes&&!Object.values(p.walkRoutes).some(r=>r.approximate)){refreshSmart().catch(()=>{});return;}
   await keyReady;const [routes,live]=await Promise.all([walkingRouter(p,activeKey),firstPrediction(p)]);
   if(seq!==drawSeq||selected!==p||!root.classList.contains('show-route'))return;
   const refined=catalog&&retimePlan(catalog,{...p,walkRoutes:routes},calculatedAt,live);if(refined)Object.assign(p,refined);else p.walkRoutes=routes;drawTop(p);updateCard(p);
   window.BSO_SHOW_TRIP(p,true);status(refined?navigationStatus(p):'Caminhada atualizada · horários ainda estimados.');
  }catch(e){if(seq===drawSeq)status('Não foi possível atualizar o trajeto. Volte às opções e escolha novamente.');console.error('BSO itinerary',e);}
 }
 function render(){
  const mode=$('journeySort').value,ordered=sortJourneys(plans,mode),fastest=sortJourneys(plans,'fastest')[0],recommended=sortJourneys(plans,'recommended')[0];
  results.replaceChildren();$('journeyCount').textContent=plans.length+(plans.length===1?' trajeto':' trajetos');
  ordered.forEach((p,i)=>{
   const card=document.createElement('article');card.className='trip-option';card.plan=p;card.index=i;card.label=mode==='recommended'&&p===recommended?'Recomendado':p===fastest?'Mais rápido':i===0&&mode==='walk'?'Menos caminhada':i===0&&mode==='transfers'?'Menos baldeações':p.transfers===0?'Direto':'Alternativa';
   bindCard(card,p,i,card.label);results.append(card);
  });
 }
 $('journeySort').onchange=()=>{if(plans.length)showOptions();};
 const status=s=>msg.textContent=s;
 let activeKey=DEFAULT_GEOAPIFY_KEY;
 const keyReady=Preferences.get({key:keyName}).then(r=>{activeKey=normalizeGeoKey(r.value)||DEFAULT_GEOAPIFY_KEY;}).catch(()=>{});
 window.BSO_LIVE_NAVIGATION={activeWalkingStage,walkingProgress,walkingText,passengerHeading,createPassengerCourse,createPassengerMotion,routeGuidance,busNavigation,cameraLeadPixels,cameraWorldOffset,reroute:async(from,to)=>{await keyReady;return walkingRouter.segment({from,to},activeKey);}};
 const open=async()=>{if(window.BSO_PANE){if(plans.length)showOptions();else {window.BSO_PANE('trip');syncPresentation();}}else if(!d.open)d.showModal();};
 document.querySelectorAll('[data-trip-planner]').forEach(b=>b.onclick=open);
 const labels={origin:'Origem',dest:'Destino'};
 const history=createAddressHistory(localStorage);
 const googlePlaces=initGooglePlacesSearch(Preferences);
 const recent=q=>history.list(q).map(p=>({...p,recent:true}));
 const biasPosition=()=>window.BSO_MOBILE?.addressPosition?.();
 let indexPromise;
 const local=async q=>{const index=await (indexPromise??=loadCatalog().then(createLocalAddressIndex).catch(e=>{indexPromise=null;throw e;}));return index(q,biasPosition());};
 const lookup=createAddressLookup({remote:async(value,autocomplete,position)=>{
  await keyReady;
  const query=autocomplete?autocompleteQuery(value,activeKey,position):geoQuery(value,activeKey,position);
  const r=await CapacitorHttp.get({url:'https://api.geoapify.com/v1/geocode/'+(autocomplete?'autocomplete':'search')+'?'+query,connectTimeout:8000,readTimeout:10000});
  if(r.status===401||r.status===403)throw Error('Busca de endereços indisponível. Tente novamente mais tarde.');
  if(r.status===429)throw Error('Muitas consultas. Tente novamente em instantes.');
  if(r.status!==200)throw Error('Não foi possível buscar endereços. Tente novamente.');
  return geoResults(typeof r.data==='string'?JSON.parse(r.data):r.data,value);
 }});
 async function geocode(value,manual=true){
  const coords=/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(value);
  if(coords&&Math.abs(+coords[1])<=90&&Math.abs(+coords[2])<=180)return [{name:value,lat:+coords[1],lon:+coords[2]}];
  return lookup(value,!manual,biasPosition());
 }
 function assign(which,p){if(which==='origin')origin=p;else dest=p;$(which+'Address').value=p.name;$(which+'Address').dataset.provider=isGooglePoint(p)?'Google Maps':'';$(which+'Choices').replaceChildren();clearResults();$('show'+(which==='origin'?'Origin':'Dest')+'Map').hidden=false;}
 $('showOriginMap').onclick=()=>{if(origin)window.BSO_SHOW_ADDRESS?.(origin);};
 $('showDestMap').onclick=()=>{if(dest)window.BSO_SHOW_ADDRESS?.(dest);};
 const addressForm=$('addressSearch'),addressInput=$('addressQuery'),addressChoices=$('addressChoices'),addressStatus=$('addressStatus');
 function googleLink(parent,open){const link=document.createElement('button');link.type='button';link.className='text-btn google-search-link';link.textContent='Buscar no Google Maps';link.onclick=open;parent?.append(link);return link;}
 function addressSelected(p){if(!isGooglePoint(p))history.add(p);addressForm.hidden=true;$('addressToggle').setAttribute('aria-expanded','false');addressStatus.textContent='';window.BSO_SHOW_ADDRESS?.(p);}
 const openAddressGoogle=()=>{addressSearch.cancel();googlePlaces.open({query:addressInput.value,position:biasPosition(),select:addressSelected,fallback:q=>{addressInput.value=q;addressSearch.search(true);}});};
 const manualAddress=async()=>{await googlePlaces.ready;return googlePlaces.enabled()?openAddressGoogle():addressSearch.search(true);};
 const addressSearch=bindSuggestions({input:addressInput,box:addressChoices,lookup:geocode,recent,local,manualSearch:manualAddress,status:s=>addressStatus.textContent=s,select:addressSelected});
 googleLink(addressForm,openAddressGoogle);
 $('addressToggle').onclick=()=>{const open=addressForm.hidden;addressForm.hidden=!open;$('addressToggle').setAttribute('aria-expanded',String(open));if(open)addressInput.focus();else addressSearch.cancel();};
 addressForm.onsubmit=e=>{e.preventDefault();manualAddress();};
 const tripSuggestions={};
 for(const which of ['origin','dest']){
  const input=$(which+'Address'),choices=$(which+'Choices');
  const selectPoint=p=>{if(!isGooglePoint(p))history.add(p);assign(which,p);status(isGooglePoint(p)?'Local selecionado pelo Google Maps.':'');};
  const openGoogle=()=>{tripSuggestions[which].cancel();googlePlaces.open({query:input.value,position:biasPosition(),select:selectPoint,fallback:q=>{input.value=q;tripSuggestions[which].search(true);}});};
  const manualSearch=async()=>{await googlePlaces.ready;return googlePlaces.enabled()?openGoogle():tripSuggestions[which].search(true);};
  tripSuggestions[which]=bindSuggestions({input,box:choices,lookup:geocode,recent,local,manualSearch,status,select:selectPoint,changed:()=>{if(which==='origin')origin=null;else dest=null;input.dataset.provider='';$('show'+(which==='origin'?'Origin':'Dest')+'Map').hidden=true;clearResults();++request;}});
  $(which+'Find').onclick=manualSearch;
  googleLink(input.closest('.query-field')?.querySelector('.trip-actions'),openGoogle);
 }
 $('tripGps').onclick=async()=>{const button=$('tripGps');if(button.disabled)return;tripSuggestions.origin.cancel();const seq=++request;button.disabled=true;status('Obtendo localização…');try{const p=await window.BSO_MOBILE.getPosition();if(seq!==request)return;const approximate=p.coords.accuracy>150;assign('origin',{name:approximate?'Minha localização (aproximada)':'Minha localização',lat:p.coords.latitude,lon:p.coords.longitude});status(approximate?'Precisão de '+Math.round(p.coords.accuracy)+' m. Confirme a origem antes de calcular.':'');}catch(e){if(seq===request)status(locationMessage(e));}finally{button.disabled=false;}};
 form.onsubmit=e=>{e.preventDefault();calculate();};
 renderItineraries();
 async function calculate(preferredKey=null){
  if(!origin||!dest){status('Selecione a origem e o destino nas sugestões.');return;}
  if(!googlePointFresh(origin)||!googlePointFresh(dest)){status('Pesquisa do Google expirou. Escolha o local novamente.');return;}
  const seq=++request,button=$('tripCalculate');button.disabled=true;$('journeyRefresh').disabled=true;
  clearResults();window.BSO_PANE('trip');syncPresentation();status('Calculando itinerários…');
  try{
   const c=await loadCatalog();await new Promise(r=>setTimeout(r,30));
   catalog=c;const at=Date.now(),found=await runPlanner(origin,dest,at,{limit:36});if(seq!==request)return;
   calculatedAt=at;plans=found.map(stylePlan);selected=null;
   if(!plans.length){clearResults();window.BSO_PANE('trip');status('Nenhum trajeto encontrado. Tente um endereço ou ponto próximo.');return;}
   const candidates=plans;plans=distinctOptions(candidates,12);$('journeySort').value='recommended';showOptions();
   if(typeof preferredKey==='string'){
    const preferred=candidates.find(p=>itineraryKey(p)===preferredKey);
    if(preferred){if(!plans.includes(preferred))plans=[preferred,...plans].slice(0,12);render();await select(preferred);return;}
    status('O itinerário favorito não está disponível agora. Confira as alternativas atuais.');return;
   }
   const refinementDraw=drawSeq;status('Verificando horários e caminhos a pé…');
   await keyReady;const refined=await refinePlans(c,candidates,at,{walkingRouter,key:activeKey,arrivals:id=>window.BSO_MOBILE.api('/stops/'+encodeURIComponent(id)+'/arrivals',String(id).startsWith('artesp:')?{allLines:true}:{}),isCurrent:()=>seq===request&&drawSeq===refinementDraw&&!selected});
   if(seq!==request||drawSeq!==refinementDraw||selected)return;
   if(refined.length){plans=refined;render();status('');}else status('Compare as opções. Horários e caminhadas iniciais estimados.');
  }catch{if(seq===request)status('Não foi possível calcular o trajeto.');}finally{button.disabled=false;$('journeyRefresh').disabled=false;}
 }
}
