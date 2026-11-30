import {CapacitorHttp} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {locationMessage} from './location.js';
import {planTrips} from './planner.js';
import {routeMarkup} from './journey-view.js';
import {initJourneySheet,sortJourneys} from './journey-sheet.js';
import {DEFAULT_GEOAPIFY_KEY,normalizeGeoKey,geoQuery,autocompleteQuery,geoResults} from './geoapify.js';
import {bindSuggestions} from './address-suggestions.js';
const $=id=>document.getElementById(id);
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keyName='geoapify-key';
export function initPlanner(loadCatalog){
 const d=$('tripPlanner');if(!d)return;
 const form=$('tripForm'),msg=$('tripMessage'),results=$('tripResults');
 let origin=null,dest=null,request=0,plans=[],selected=null,calculatedAt=0;
 const root=$('explore'),controls=$('journeyControls'),panel=root.querySelector('.panel-scroll'),endpoints=$('journeyEndpoints');
 const sheet=initJourneySheet(root,$('journeyHandle'),fit=>window.BSO_RESIZE_TRIP?.(fit));
 function clearResults(){plans=[];selected=null;results.replaceChildren();controls.hidden=true;}
 function edit(){++request;clearResults();status('');window.BSO_PANE('trip');form.hidden=false;panel.scrollTop=0;}
 $('journeyEdit').onclick=edit;$('journeyRefresh').onclick=()=>calculate();
 $('tripSwap').onclick=()=>{Object.values(tripSuggestions).forEach(x=>x.cancel());++request;const a=origin,b=dest,at=$('originAddress').value,bt=$('destAddress').value;origin=b;dest=a;$('originAddress').value=bt;$('destAddress').value=at;$('originChoices').replaceChildren();$('destChoices').replaceChildren();$('showOriginMap').hidden=!origin;$('showDestMap').hidden=!dest;clearResults();status('');};
 root.addEventListener('bso:pane',e=>{const active=e.detail.name==='trip'&&e.detail.route;form.hidden=active;endpoints.hidden=!active;controls.hidden=!plans.length||!active;});
 function select(p,expand=false){
  if(!plans.includes(p))return;selected=p;
  results.querySelectorAll('.trip-option').forEach(card=>{const active=card.plan===p;card.classList.toggle('selected',active);card.querySelector('.journey-select').setAttribute('aria-pressed',String(active));if(!active)card.querySelector('details').open=false;else if(expand)card.querySelector('details').open=true;});
  $('journeyOrigin').textContent=origin.name;$('journeyDest').textContent=dest.name;
  if(typeof window.BSO_SHOW_TRIP!=='function'){status('Mapa indisponível. Abra novamente o aplicativo.');return;}
  window.BSO_SHOW_TRIP(p,plans.filter(x=>x!==p),other=>select(other,true)).then(ok=>{if(ok&&selected===p)status('Estimativas GTFS · sem trânsito ao vivo · caminhada em linha reta');}).catch(e=>{if(selected===p)status('Falha ao desenhar o trajeto. Toque na opção novamente.');console.error(e);});
  if(expand){const card=[...results.children].find(x=>x.plan===p);if(card)requestAnimationFrame(()=>{panel.scrollTop+=card.getBoundingClientRect().top-panel.getBoundingClientRect().top-25;});}
 }
 function render(){
  const mode=$('journeySort').value,ordered=sortJourneys(plans,mode),fastest=sortJourneys(plans,'fastest')[0];
  results.replaceChildren();$('journeyCount').textContent=plans.length+(plans.length===1?' trajeto':' trajetos');
  ordered.forEach((p,i)=>{const card=document.createElement('article');card.className='trip-option';card.plan=p;card.innerHTML=routeMarkup(p,i,calculatedAt,p===fastest?'Mais rápido':i===0&&mode==='walk'?'Menos caminhada':i===0&&mode==='transfers'?'Menos baldeações':'Alternativa');
   const summary=card.querySelector('.journey-select');summary.onclick=()=>select(p,true);const detail=card.querySelector('details');detail.addEventListener('toggle',()=>{if(detail.open&&selected!==p)select(p,false);});results.append(card);
  });
  select(ordered[0]);
 }
 $('journeySort').onchange=()=>{if(plans.length){render();panel.scrollTop=0;}};
 const status=s=>msg.textContent=s;
 let activeKey=DEFAULT_GEOAPIFY_KEY;
 const keyReady=Preferences.get({key:keyName}).then(r=>{activeKey=normalizeGeoKey(r.value)||DEFAULT_GEOAPIFY_KEY;}).catch(()=>{});
 const restoreKey=async()=>{activeKey=normalizeGeoKey((await Preferences.get({key:keyName})).value)||DEFAULT_GEOAPIFY_KEY;$('geoKey').value=activeKey;};
 const open=async()=>{if(window.BSO_PANE){if(plans.length&&selected)select(selected);else window.BSO_PANE('trip');}else if(!d.open)d.showModal();await restoreKey();};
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
  if(r.status===401||r.status===403)throw Error('Chave Geoapify recusada. Confira a configuração.');
  if(r.status===429)throw Error('Limite de consultas Geoapify atingido.');
  if(r.status!==200)throw Error('Serviço de endereços indisponível.');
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
  if(!origin||!dest){status('Busque e selecione a origem e o destino.');return;}
  const seq=++request,button=$('tripCalculate');button.disabled=true;$('journeyRefresh').disabled=true;
  status('Calculando itinerários…');
  try{
   const c=await loadCatalog();await new Promise(r=>setTimeout(r,30));
   const at=Date.now(),found=planTrips(c,origin,dest,at);if(seq!==request)return;
   calculatedAt=at;plans=found;selected=null;
   if(!plans.length){clearResults();window.BSO_PANE('trip');status('Nenhum trajeto com até duas baldeações encontrado.');return;}
   status('Estimativas GTFS · sem trânsito ao vivo · caminhada em linha reta');
   $('journeySort').value='fastest';sheet.reset();render();
  }catch{if(seq===request)status('Não foi possível calcular o trajeto.');}finally{button.disabled=false;$('journeyRefresh').disabled=false;}
 }
}
