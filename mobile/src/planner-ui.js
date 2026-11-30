import {CapacitorHttp} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {Geolocation} from '@capacitor/geolocation';
import {planTrips} from './planner.js';
import {DEFAULT_GEOAPIFY_KEY,normalizeGeoKey,geoQuery,geoResults} from './geoapify.js';
const $=id=>document.getElementById(id);
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keyName='geoapify-key';
export function initPlanner(loadCatalog){
 const d=$('tripPlanner');if(!d)return;
 const form=$('tripForm'),msg=$('tripMessage'),results=$('tripResults');
 let origin=null,dest=null,request=0;
 const status=s=>msg.textContent=s;
 let activeKey=DEFAULT_GEOAPIFY_KEY;
 const keyReady=Preferences.get({key:keyName}).then(r=>{activeKey=normalizeGeoKey(r.value)||DEFAULT_GEOAPIFY_KEY;}).catch(()=>{});
 const restoreKey=async()=>{activeKey=normalizeGeoKey((await Preferences.get({key:keyName})).value)||DEFAULT_GEOAPIFY_KEY;$('geoKey').value=activeKey;};
 const open=async()=>{if(window.BSO_PANE)window.BSO_PANE('trip');else if(!d.open)d.showModal();await restoreKey();};
 document.querySelectorAll('[data-trip-planner]').forEach(b=>b.onclick=open);
 $('geoKey').onchange=async()=>{
  const raw=$('geoKey').value.trim(),key=normalizeGeoKey(raw);
  if(raw&&!key){$('geoStatus').textContent='Chave ou URL inválida.';$('geoKey').value=activeKey;return;}
  activeKey=key||DEFAULT_GEOAPIFY_KEY;await Preferences.set({key:keyName,value:activeKey});$('geoKey').value=activeKey;$('geoStatus').textContent='Configuração salva.';
 };
 $('geoTest').onclick=async()=>{const b=$('geoTest');b.disabled=true;$('geoStatus').textContent='Testando…';try{const found=await lookup('Praça da Sé');$('geoStatus').textContent=found.length?'Geoapify conectado.':'Conectado, mas sem resultados.';}catch(e){$('geoStatus').textContent=e.message;}finally{b.disabled=false;}};
 const labels={origin:'Origem',dest:'Destino'};
 async function lookup(value){
  await keyReady;
  const r=await CapacitorHttp.get({url:'https://api.geoapify.com/v1/geocode/search?'+geoQuery(value,activeKey),connectTimeout:10000,readTimeout:15000});
  if(r.status===401||r.status===403)throw Error('Chave Geoapify recusada. Confira a configuração.');
  if(r.status===429)throw Error('Limite de consultas Geoapify atingido.');
  if(r.status!==200)throw Error('Serviço de endereços indisponível.');
  return geoResults(typeof r.data==='string'?JSON.parse(r.data):r.data);
 }
 async function geocode(value){
  const coords=/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(value);
  if(coords&&Math.abs(+coords[1])<=90&&Math.abs(+coords[2])<=180)return [{name:value,lat:+coords[1],lon:+coords[2]}];
  let failure;try{const found=await lookup(value);if(found.length)return found;}catch(e){failure=e;}
  const c=await loadCatalog(),q=norm(value);
  const stops=Object.values(c.stops).filter(s=>norm(s.name+' '+s.description).includes(q)).slice(0,8).map(s=>({name:s.name+' · '+s.description,lat:s.lat,lon:s.lon}));
  if(!stops.length&&failure)throw failure;return stops;
 }
 function assign(which,p){if(which==='origin')origin=p;else dest=p;$(which+'Address').value=p.name;$(which+'Choices').replaceChildren();results.replaceChildren();$('show'+(which==='origin'?'Origin':'Dest')+'Map').hidden=false;}
 $('showOriginMap').onclick=()=>{if(origin)window.BSO_SHOW_ADDRESS?.(origin);};
 $('showDestMap').onclick=()=>{if(dest)window.BSO_SHOW_ADDRESS?.(dest);};
 const addressForm=$('addressSearch'),addressInput=$('addressQuery'),addressChoices=$('addressChoices'),addressStatus=$('addressStatus');
 let addressSeq=0;
 $('addressToggle').onclick=()=>{const open=addressForm.hidden;addressForm.hidden=!open;$('addressToggle').setAttribute('aria-expanded',String(open));if(open)addressInput.focus();else{++addressSeq;addressChoices.replaceChildren();addressStatus.textContent='';}};
 addressInput.oninput=()=>{++addressSeq;addressChoices.replaceChildren();addressStatus.textContent='';};
 addressForm.onsubmit=async e=>{e.preventDefault();const q=addressInput.value.trim();if(q.length<3){addressStatus.textContent='Informe rua, número ou local.';return;}const seq=++addressSeq;addressChoices.replaceChildren();addressStatus.textContent='Buscando…';try{const found=await geocode(q);if(seq!==addressSeq)return;addressStatus.textContent=found.length?'Selecione o endereço.':'Nenhum endereço encontrado.';for(const p of found){const b=document.createElement('button');b.type='button';b.className='nearby-link';b.textContent=p.name;b.onclick=()=>{++addressSeq;addressInput.value=p.name;addressChoices.replaceChildren();addressStatus.textContent='';addressForm.hidden=true;$('addressToggle').setAttribute('aria-expanded','false');window.BSO_SHOW_ADDRESS?.(p);};addressChoices.append(b);}}catch(e){if(seq===addressSeq)addressStatus.textContent=e.message;}};
 for(const which of ['origin','dest']){
  const input=$(which+'Address'),choices=$(which+'Choices');
  input.oninput=()=>{if(which==='origin')origin=null;else dest=null;$('show'+(which==='origin'?'Origin':'Dest')+'Map').hidden=true;choices.replaceChildren();results.replaceChildren();++request;};
  $(which+'Find').onclick=async()=>{
   const q=input.value.trim();if(q.length<3){status('Informe '+labels[which].toLowerCase()+'.');return;}
   const seq=++request;status('Buscando…');choices.replaceChildren();
   try{const found=await geocode(q);if(seq!==request)return;status(found.length?'Selecione o endereço correto.':'Nenhum endereço encontrado. Confira a rua e o número.');
    for(const p of found){const b=document.createElement('button');b.type='button';b.className='nearby-link';b.textContent=p.name;b.onclick=()=>{assign(which,p);status('');};choices.append(b);}
   }catch(e){if(seq===request)status(e.message);}
  };
 }
 $('tripGps').onclick=async()=>{try{await Geolocation.requestPermissions();const p=await Geolocation.getCurrentPosition({enableHighAccuracy:true,timeout:10000});assign('origin',{name:'Minha localização',lat:p.coords.latitude,lon:p.coords.longitude});status('');}catch{status('Localização indisponível.');}};
 form.onsubmit=async e=>{
  e.preventDefault();if(!origin||!dest){status('Busque e selecione a origem e o destino.');return;}
  const seq=++request,button=$('tripCalculate');button.disabled=true;results.replaceChildren();status('Calculando itinerários…');
  try{const c=await loadCatalog();await new Promise(r=>setTimeout(r,30));const plans=planTrips(c,origin,dest);if(seq!==request)return;
   status(plans.length?'Estimativa GTFS · caminhada em linha reta · sem trânsito ao vivo.':'Nenhum trajeto direto ou com uma baldeação no mesmo ponto encontrado.');
   plans.forEach((p,i)=>{
    const card=document.createElement('article');card.className='trip-option';
    card.innerHTML='<strong>'+ (i===0?'Melhor estimativa · ':'')+p.minutes+' min</strong><p>'+p.transfers+' baldeação(ões) · '+p.walking+' m a pé (linha reta)</p>'+
    p.legs.map(l=>'<div class="trip-leg"><b>'+esc(l.line)+'</b> '+esc(l.destination)+'<small>Embarque: '+esc(l.from.name)+' · espera ~'+l.wait+' min</small><small>Desembarque: '+esc(l.to.name)+' · '+l.minutes+' min no ônibus</small></div>').join('');
    const b=document.createElement('button');b.type='button';b.className='btn ghost small';b.textContent='Ver no mapa';b.onclick=()=>{if(typeof d.close==='function')d.close();window.BSO_SHOW_TRIP?.(p);};card.append(b);results.append(card);
   });
  }catch{if(seq===request)status('Não foi possível calcular o trajeto.');}finally{button.disabled=false;}
 };
}
