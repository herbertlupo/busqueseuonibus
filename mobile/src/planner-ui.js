import {CapacitorHttp} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {locationMessage} from './location.js';
import {planTripsHybrid} from './planner.js';
import {routeMarkup,topSummary,journeyInspectionTarget} from './journey-view.js';
import {stylePlan,createWalkingRouter,navigationStatus} from './journey-navigation.js';
import {sortJourneys} from './journey-sheet.js';
import {DEFAULT_GEOAPIFY_KEY,normalizeGeoKey,geoQuery,autocompleteQuery,geoResults} from './geoapify.js';
import {bindSuggestions} from './address-suggestions.js';
import {createTripTracking} from './trip-tracking.js';
import {refinePlans,retimePlan,distinctOptions} from './journey-timing.js';
const $=id=>document.getElementById(id);
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keyName='geoapify-key';
export function initPlanner(loadCatalog,getToken){
 const d=$('tripPlanner');if(!d)return;
 const form=$('tripForm'),msg=$('tripMessage'),results=$('tripResults');
 let origin=null,dest=null,request=0,plans=[],selected=null,calculatedAt=0,drawSeq=0,catalog=null,inspectedPlan=null;
 const walkingRouter=createWalkingRouter(CapacitorHttp),top=$('journeyTopSummary'),legend=$('journeyLegend');
 const root=$('explore'),controls=$('journeyControls'),panel=root.querySelector('.panel-scroll'),endpoints=$('journeyEndpoints');
 const tracking=createTripTracking(getToken);$('startTrip').onclick=()=>{if(selected)tracking.start(selected);};

 function syncPresentation(name=root.dataset.pane,route=root.classList.contains('show-route')){
  const active=name==='trip'&&route,options=name==='trip'&&!route&&plans.length>0;
  root.classList.toggle('trip-options',options);
  form.hidden=active||options;endpoints.hidden=!(active||options);controls.hidden=name!=='trip'||!plans.length;
  top.hidden=!active;legend.hidden=!active;$('startTrip').hidden=!active;$('journeyBack').hidden=!active;$('routeBack').hidden=!active;
  $('journeyControlsTitle').textContent=active?'Itinerário sugerido':'Escolha seu trajeto';
  if(active||options){$('journeyOrigin').textContent=origin?.name||'';$('journeyDest').textContent=dest?.name||'';}
 }
 function clearResults(){inspectedPlan=null;$('returnToJourney').hidden=true;++drawSeq;plans=[];selected=null;results.replaceChildren();syncPresentation();}
 function showOptions(){
  ++drawSeq;selected=null;window.BSO_PANE('trip');syncPresentation();render();
  status('');panel.scrollTop=0;document.querySelector('#explore .workspace')?.scrollTo({top:0,behavior:'auto'});window.scrollTo({top:0,behavior:'auto'});
 }
 function edit(){++request;clearResults();status('');window.BSO_PANE('trip');form.hidden=false;panel.scrollTop=0;}
 $('journeyEdit').onclick=edit;$('journeyRefresh').onclick=()=>calculate();$('journeyBack').onclick=showOptions;$('routeBack').onclick=showOptions;
 $('tripSwap').onclick=()=>{Object.values(tripSuggestions).forEach(x=>x.cancel());++request;const a=origin,b=dest,at=$('originAddress').value,bt=$('destAddress').value;origin=b;dest=a;$('originAddress').value=bt;$('destAddress').value=at;$('originChoices').replaceChildren();$('destChoices').replaceChildren();$('showOriginMap').hidden=!origin;$('showDestMap').hidden=!dest;clearResults();status('');};
 root.addEventListener('bso:pane',e=>{const active=e.detail.name==='trip'&&e.detail.route;if(!active)++drawSeq;if(e.detail.name!=='trip')++request;syncPresentation(e.detail.name,e.detail.route);});
 function inspectPoint(p,key){
  if(selected!==p||!plans.includes(p))return;
  const target=journeyInspectionTarget(p,key);if(!target)return;
  inspectedPlan=p;window.BSO_INSPECT_JOURNEY_POINT?.(target.point,target.stopId);
  $('returnToJourney').hidden=false;
 }
 $('returnToJourney').onclick=()=>{const p=inspectedPlan;if(!p||!plans.includes(p))return;inspectedPlan=null;$('returnToJourney').hidden=true;select(p);};
 root.addEventListener('bso:journey-point',e=>{if(selected)inspectPoint(selected,e.detail);});
 function bindCard(card,p,i,label){
  card.innerHTML=routeMarkup(p,i,calculatedAt,label);
  card.querySelector('.journey-select').onclick=()=>select(p);
  const b=document.createElement('button');b.type='button';b.className='btn ghost small journey-map-button';b.textContent='Escolher trajeto';b.onclick=()=>select(p);card.append(b);
  card.querySelectorAll('[data-journey-inspect]').forEach(b=>b.onclick=()=>inspectPoint(p,b.dataset.journeyInspect));
  card.querySelectorAll('[data-journey-step]').forEach(step=>step.onclick=()=>{if(selected===p)window.BSO_FOCUS_STEP?.(step.dataset.journeyStep);});
 }
 async function firstPrediction(p){
  const l=p.legs[0];if(l.source!=='SPTrans'||!l.from?.id)return null;
  let timer;try{return await Promise.race([window.BSO_MOBILE.api('/stops/'+encodeURIComponent(l.from.id)+'/arrivals').catch(()=>null),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),8000);})]);}finally{clearTimeout(timer);}
 }
 function updateCard(p){
  const card=[...results.children].find(c=>c.plan===p);if(!card)return;
  bindCard(card,p,card.index,card.label);card.classList.add('selected');card.querySelector('.journey-select').setAttribute('aria-pressed','true');card.querySelector('details').open=true;
 }
 async function select(p){
  if(!plans.includes(p))return;inspectedPlan=null;$('returnToJourney').hidden=true;selected=p;const seq=++drawSeq;
  results.querySelectorAll('.trip-option').forEach(card=>{const active=card.plan===p;card.classList.toggle('selected',active);card.querySelector('.journey-select').setAttribute('aria-pressed',String(active));card.querySelector('details').open=active;});
  $('journeyOrigin').textContent=p.origin.name;$('journeyDest').textContent=p.dest.name;top.innerHTML=topSummary(p,calculatedAt);
  if(typeof window.BSO_SHOW_TRIP!=='function'){status('Mapa indisponível. Abra novamente o aplicativo.');return;}
  try{
   window.BSO_SHOW_TRIP(p);status(navigationStatus(p));
   if(p.walkRoutes&&!Object.values(p.walkRoutes).some(r=>r.approximate))return;
   await keyReady;const [routes,live]=await Promise.all([walkingRouter(p,activeKey),firstPrediction(p)]);
   if(seq!==drawSeq||selected!==p||!root.classList.contains('show-route'))return;
   const refined=catalog&&retimePlan(catalog,{...p,walkRoutes:routes},calculatedAt,live);if(refined)Object.assign(p,refined);else {status('Não foi possível confirmar os horários após recalcular a caminhada. Atualize a pesquisa.');return;}top.innerHTML=topSummary(p,calculatedAt);updateCard(p);
   window.BSO_SHOW_TRIP(p,true);status(navigationStatus(p));
  }catch(e){if(seq===drawSeq)status('Não foi possível atualizar o trajeto. Volte às opções e escolha novamente.');console.error('BSO itinerary',e);}
 }
 function render(){
  const mode=$('journeySort').value,ordered=sortJourneys(plans,mode),fastest=sortJourneys(plans,'fastest')[0];
  results.replaceChildren();$('journeyCount').textContent=plans.length+(plans.length===1?' trajeto':' trajetos');
  ordered.forEach((p,i)=>{
   const card=document.createElement('article');card.className='trip-option';card.plan=p;card.index=i;card.label=p===fastest?'Mais rápido':i===0&&mode==='walk'?'Menos caminhada':i===0&&mode==='transfers'?'Menos baldeações':'Alternativa';
   bindCard(card,p,i,card.label);results.append(card);
  });
  // Rendering alternatives never selects a route or calls the walking service.
 }
 $('journeySort').onchange=()=>{if(plans.length)showOptions();};
 const status=s=>msg.textContent=s;
 let activeKey=DEFAULT_GEOAPIFY_KEY;
 const keyReady=Preferences.get({key:keyName}).then(r=>{activeKey=normalizeGeoKey(r.value)||DEFAULT_GEOAPIFY_KEY;$('geoKey').value=activeKey;}).catch(()=>{$('geoKey').value=activeKey;});
 const restoreKey=async()=>{activeKey=normalizeGeoKey((await Preferences.get({key:keyName})).value)||DEFAULT_GEOAPIFY_KEY;$('geoKey').value=activeKey;};
 const open=async()=>{if(window.BSO_PANE){if(plans.length)showOptions();else {window.BSO_PANE('trip');syncPresentation();}}else if(!d.open)d.showModal();};
 document.querySelectorAll('[data-mobile-settings]').forEach(b=>b.addEventListener('click',()=>restoreKey().catch(()=>{})));
 document.querySelectorAll('[data-trip-planner]').forEach(b=>b.onclick=open);
 $('geoKey').onchange=async()=>{
  const raw=$('geoKey').value.trim(),key=normalizeGeoKey(raw);
  if(raw&&!key){$('geoStatus').textContent='Chave ou URL inválida.';$('geoKey').value=activeKey;return;}
  activeKey=key||DEFAULT_GEOAPIFY_KEY;await Preferences.set({key:keyName,value:activeKey});window.BSO_MOBILE?.setMapKey(activeKey);$('geoKey').value=activeKey;$('geoStatus').textContent='Configuração salva.';
 };
 $('geoTest').onclick=async()=>{const b=$('geoTest');b.disabled=true;$('geoStatus').textContent='Testando…';try{const found=await lookup('Praça da Sé');$('geoStatus').textContent=found.length?'Geoapify conectado.':'Conectado, mas sem resultados.';}catch(e){$('geoStatus').textContent=e.message;}finally{b.disabled=false;}};
 const labels={origin:'Origem',dest:'Destino'};
 const suggestionCache=new Map();
 async function lookup(value,autocomplete=false){
  await keyReady;
  const key=(autocomplete?'a:':'s:')+activeKey+':'+value.toLowerCase();if(suggestionCache.has(key))return suggestionCache.get(key);
  const query=autocomplete?autocompleteQuery(value,activeKey):geoQuery(value,activeKey);
  const r=await CapacitorHttp.get({url:'https://api.geoapify.com/v1/geocode/'+(autocomplete?'autocomplete':'search')+'?'+query,connectTimeout:10000,readTimeout:15000});
  if(r.status===401||r.status===403)throw Error('Busca de endereços indisponível. Confira as configurações.');
  if(r.status===429)throw Error('Muitas consultas. Tente novamente em instantes.');
  if(r.status!==200)throw Error('Não foi possível buscar endereços. Tente novamente.');
  const found=geoResults(typeof r.data==='string'?JSON.parse(r.data):r.data);if(suggestionCache.size>=40)suggestionCache.delete(suggestionCache.keys().next().value);suggestionCache.set(key,found);return found;
 }
 async function geocode(value,manual=true){
  const coords=/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(value);
  if(coords&&Math.abs(+coords[1])<=90&&Math.abs(+coords[2])<=180)return [{name:value,lat:+coords[1],lon:+coords[2]}];
  let failure;try{const found=await lookup(value,!manual);if(found.length||!manual)return found;}catch(e){failure=e;if(!manual)throw e;}
  const c=await loadCatalog(),q=norm(value);
  const stops=Object.values(c.stops).filter(s=>norm(s.name+' '+s.description).includes(q)).slice(0,8).map(s=>({name:s.name+' · '+s.description,lat:s.lat,lon:s.lon}));
  if(!stops.length&&failure)throw failure;return stops;
 }
 function assign(which,p){if(which==='origin')origin=p;else dest=p;$(which+'Address').value=p.name;$(which+'Choices').replaceChildren();clearResults();$('show'+(which==='origin'?'Origin':'Dest')+'Map').hidden=false;}
 $('showOriginMap').onclick=()=>{if(origin)window.BSO_SHOW_ADDRESS?.(origin);};
 $('showDestMap').onclick=()=>{if(dest)window.BSO_SHOW_ADDRESS?.(dest);};
 const addressForm=$('addressSearch'),addressInput=$('addressQuery'),addressChoices=$('addressChoices'),addressStatus=$('addressStatus');
 const addressSearch=bindSuggestions({input:addressInput,box:addressChoices,lookup:geocode,status:s=>addressStatus.textContent=s,select:p=>{addressForm.hidden=true;$('addressToggle').setAttribute('aria-expanded','false');addressStatus.textContent='';window.BSO_SHOW_ADDRESS?.(p);}});
 $('addressToggle').onclick=()=>{const open=addressForm.hidden;addressForm.hidden=!open;$('addressToggle').setAttribute('aria-expanded',String(open));if(open)addressInput.focus();else addressSearch.cancel();};
 addressForm.onsubmit=e=>{e.preventDefault();addressSearch.search(true);};
 const tripSuggestions={};
 for(const which of ['origin','dest']){
  const input=$(which+'Address'),choices=$(which+'Choices');
  tripSuggestions[which]=bindSuggestions({input,box:choices,lookup:geocode,status,select:p=>{assign(which,p);status('');},changed:()=>{if(which==='origin')origin=null;else dest=null;$('show'+(which==='origin'?'Origin':'Dest')+'Map').hidden=true;clearResults();++request;}});
  $(which+'Find').onclick=()=>tripSuggestions[which].search(true);
 }
 $('tripGps').onclick=async()=>{const button=$('tripGps');if(button.disabled)return;tripSuggestions.origin.cancel();const seq=++request;button.disabled=true;status('Obtendo localização…');try{const p=await window.BSO_MOBILE.getPosition();if(seq!==request)return;const approximate=p.coords.accuracy>150;assign('origin',{name:approximate?'Minha localização (aproximada)':'Minha localização',lat:p.coords.latitude,lon:p.coords.longitude});status(approximate?'Precisão de '+Math.round(p.coords.accuracy)+' m. Confirme a origem antes de calcular.':'');}catch(e){if(seq===request)status(locationMessage(e));}finally{button.disabled=false;}};
 form.onsubmit=e=>{e.preventDefault();calculate();};
 async function calculate(){
  if(!origin||!dest){status('Selecione a origem e o destino nas sugestões.');return;}
  const seq=++request,button=$('tripCalculate');button.disabled=true;$('journeyRefresh').disabled=true;
  clearResults();window.BSO_PANE('trip');syncPresentation();status('Calculando itinerários…');
  try{
   const c=await loadCatalog();await new Promise(r=>setTimeout(r,30));
   catalog=c;const at=Date.now(),found=planTripsHybrid(c,origin,dest,at,{limit:24});if(seq!==request)return;
   calculatedAt=at;plans=found.map(stylePlan);selected=null;
   if(!plans.length){clearResults();window.BSO_PANE('trip');status('Nenhum trajeto encontrado. Tente um endereço ou ponto próximo.');return;}
   const candidates=plans;plans=distinctOptions(candidates,8);$('journeySort').value='fastest';showOptions();
   const refinementDraw=drawSeq;status('Verificando horários e caminhos a pé…');
   await keyReady;const refined=await refinePlans(c,candidates,at,{walkingRouter,key:activeKey,arrivals:id=>window.BSO_MOBILE.api('/stops/'+encodeURIComponent(id)+'/arrivals'),isCurrent:()=>seq===request&&drawSeq===refinementDraw&&!selected});
   if(seq!==request||drawSeq!==refinementDraw||selected)return;
   if(refined.length){plans=refined;render();status('');}else status('Compare as opções. Horários e caminhadas iniciais estimados.');
  }catch{if(seq===request)status('Não foi possível calcular o trajeto.');}finally{button.disabled=false;$('journeyRefresh').disabled=false;}
 }
}
