import {CapacitorHttp} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {Geolocation} from '@capacitor/geolocation';
import {planTrips} from './planner.js';
const $=id=>document.getElementById(id);
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keyName='geoapify-key';
export function initPlanner(loadCatalog){
 const d=$('tripPlanner');if(!d)return;
 const form=$('tripForm'),msg=$('tripMessage'),results=$('tripResults');
 let origin=null,dest=null,request=0;
 const status=s=>msg.textContent=s;
 const open=async()=>{if(window.BSO_PANE)window.BSO_PANE('trip');else if(!d.open)d.showModal();$('geoKey').value=(await Preferences.get({key:keyName})).value||'';};
 document.querySelectorAll('[data-trip-planner]').forEach(b=>b.onclick=open);
 $('geoKey').onchange=async()=>{await Preferences.set({key:keyName,value:$('geoKey').value.trim()});};
 const labels={origin:'Origem',dest:'Destino'};
 async function geocode(value){
  const c=await loadCatalog(),q=norm(value);
  const coords=/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(value);
  if(coords&&Math.abs(+coords[1])<=90&&Math.abs(+coords[2])<=180)return [{name:value,lat:+coords[1],lon:+coords[2]}];
  const key=$('geoKey').value.trim();
  if(key){
   const query=new URLSearchParams({text:value+', São Paulo, Brasil',filter:'countrycode:br',bias:'proximity:-46.6333,-23.5505',limit:'5',format:'json',apiKey:key});
   const r=await CapacitorHttp.get({url:'https://api.geoapify.com/v1/geocode/search?'+query,connectTimeout:10000,readTimeout:15000});
   if(r.status!==200)throw Error('Não foi possível consultar endereços. Confira a chave Geoapify.');
   const data=typeof r.data==='string'?JSON.parse(r.data):r.data;
   return (data.results||[]).filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)).map(x=>({name:x.formatted,lat:x.lat,lon:x.lon}));
  }
  return Object.values(c.stops).filter(s=>norm(s.name+' '+s.description).includes(q)).slice(0,8).map(s=>({name:s.name+' · '+s.description,lat:s.lat,lon:s.lon}));
 }
 function assign(which,p){if(which==='origin')origin=p;else dest=p;$(which+'Address').value=p.name;$(which+'Choices').replaceChildren();}
 for(const which of ['origin','dest']){
  const input=$(which+'Address'),choices=$(which+'Choices');
  input.oninput=()=>{if(which==='origin')origin=null;else dest=null;choices.replaceChildren();++request;};
  $(which+'Find').onclick=async()=>{
   const q=input.value.trim();if(q.length<3){status('Informe '+labels[which].toLowerCase()+'.');return;}
   const seq=++request;status('Buscando…');choices.replaceChildren();
   try{const found=await geocode(q);if(seq!==request)return;status(found.length?'Selecione o endereço correto.':'Nenhum resultado. Confira o endereço ou configure a chave Geoapify.');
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
