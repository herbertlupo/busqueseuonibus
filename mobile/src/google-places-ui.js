// Google Places UI Kit is explicitly licensed for use alongside non-Google maps.
// Use the official searchable UI (including its attribution), not the Places REST API.
export const GOOGLE_PLACES_KEY='google-places-ui-key';
export const GOOGLE_PROVIDER='GOOGLE_PLACES_UI_KIT';
export const GOOGLE_COORDINATE_TTL=28*86400000;
export const normalizePlacesKey=value=>/^[A-Za-z0-9_-]{20,128}$/.test(String(value??'').trim())?String(value).trim():'';
export const isGooglePoint=p=>p?.provider===GOOGLE_PROVIDER;
export function googlePointFresh(p,now=Date.now()){
 return !isGooglePoint(p)||Number.isFinite(p.googleFetchedAt)&&p.googleFetchedAt<=now&&now-p.googleFetchedAt<GOOGLE_COORDINATE_TTL;
}
export function googlePlacePoint(place,query,now=Date.now()){
 const location=place?.location,lat=typeof location?.lat==='function'?location.lat():location?.lat,lon=typeof location?.lng==='function'?location.lng():location?.lng;
 const name=String(query??'').trim().slice(0,240);
 if(!name||typeof place?.id!=='string'||!place.id||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;
 // The widget returns place ID/location/viewport, not the shown business name.
 // Keep the USER'S search label rather than scraping the widget or fetching extra details.
 return {name,lat,lon,provider:GOOGLE_PROVIDER,googlePlaceId:place.id,googleFetchedAt:now};
}
export function googleBias(position){
 const lat=position?.lat,lon=position?.lon;
 return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-34&&lat<=6&&lon>=-74&&lon<=-34
  ?{lat:Number(lat.toFixed(2)),lng:Number(lon.toFixed(2))}:{lat:-23.55,lng:-46.63};
}
export function makePlacesLoader(win=window,doc=document,timeout=16000){
 let pending=null,loadedKey=null;
 return function load(key){
  if(!normalizePlacesKey(key))return Promise.reject(Error('Configure uma chave do Google Places.'));
  if(loadedKey&&loadedKey!==key)return Promise.reject(Error('Chave alterada. Feche e abra o aplicativo.'));
  if(pending)return pending;
  loadedKey=key;
  const work=new Promise((resolve,reject)=>{
   const script=doc.createElement('script'),callback='__bsoGooglePlacesReady';
   let complete=false,timer;
   const finish=(err,lib)=>{
    if(complete)return;complete=true;clearTimeout(timer);win[callback]=()=>{};
    if(err){script.remove();reject(err);}else resolve(lib);
   };
   const previousAuthFailure=win.gm_authFailure;
   win.gm_authFailure=()=>{
    if(typeof previousAuthFailure==='function')previousAuthFailure();
    finish(Error('Chave recusada pelo Google. Confira APIs, restrições e faturamento.'));
   };
   win[callback]=async()=>{
    try{
     const lib=await win.google.maps.importLibrary('places');
     if(typeof lib.PlaceSearchElement!=='function'||typeof lib.PlaceTextSearchRequestElement!=='function')throw Error('Places UI Kit indisponível nesta versão.');
     finish(null,lib);
    }catch{finish(Error('Não foi possível carregar o Google Places UI Kit.'));}
   };
   const params=new URLSearchParams({key,loading:'async',callback,language:'pt-BR',region:'BR',v:'weekly'});
   script.src='https://maps.googleapis.com/maps/api/js?'+params;script.async=true;
   script.onerror=()=>finish(Error('Não foi possível conectar ao Google Maps.'));
   timer=setTimeout(()=>finish(Error('Tempo limite ao conectar ao Google Maps.')),timeout);
   doc.head.append(script);
  });
  pending=work.catch(e=>{pending=null;loadedKey=null;throw e;});
  return pending;
 };
}
const el=(doc,tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
// The user's own browser-restricted key is stored on the device; never committed.
export function initGooglePlacesSearch(preferences,{doc=document,win=window,load=makePlacesLoader(win,doc)}={}){
 let key='',revision=0,active=null;
 const settings=doc.getElementById('mobileSettings');
 const config=el(doc,'details','google-places-config'),summary=el(doc,'summary','','Pesquisa de locais · Google Maps');
 const hint=el(doc,'p','muted','Use uma chave do Google Cloud com Maps JavaScript API e Places UI Kit habilitados. A busca pode gerar cobranças conforme seu plano.');
 const keyInput=el(doc,'input','google-places-key');keyInput.type='password';keyInput.autocomplete='off';keyInput.placeholder='Chave de API do Google';keyInput.setAttribute('aria-label','Chave de API do Google Maps');
 const actions=el(doc,'div','google-places-actions'),save=el(doc,'button','btn small','Salvar chave'),remove=el(doc,'button','btn ghost small','Remover chave');save.type=remove.type='button';actions.append(save,remove);
 const configStatus=el(doc,'p','muted');configStatus.setAttribute('role','status');
 const docs=el(doc,'a','google-places-help','Como configurar o Google Places');docs.href='https://developers.google.com/maps/documentation/javascript/places-ui-kit/get-started?hl=pt-br';docs.target='_blank';docs.rel='noopener noreferrer';
 const updateStatus=()=>{configStatus.textContent=key?'Chave configurada neste aparelho.':'Google Maps ainda não configurado.';keyInput.placeholder=key?'Chave salva · digite outra para substituir':'Chave de API do Google';remove.hidden=!key;};
 config.append(summary,hint,keyInput,actions,configStatus,docs);settings?.append(config);
 const ready=preferences.get({key:GOOGLE_PLACES_KEY}).then(r=>{if(!revision){key=normalizePlacesKey(r.value);updateStatus();}}).catch(()=>updateStatus());
 updateStatus();
 save.onclick=async()=>{
  const value=normalizePlacesKey(keyInput.value);if(!value){configStatus.textContent='Digite uma chave válida.';return;}
  const old=key;revision++;save.disabled=remove.disabled=true;
  try{await preferences.set({key:GOOGLE_PLACES_KEY,value});key=value;keyInput.value='';updateStatus();if(old&&old!==key)configStatus.textContent='Chave salva. Feche e abra o aplicativo para aplicar a troca.';}
  catch{configStatus.textContent='Não foi possível salvar a chave neste aparelho.';}
  finally{save.disabled=remove.disabled=false;}
 };
 remove.onclick=async()=>{revision++;save.disabled=remove.disabled=true;try{await preferences.remove({key:GOOGLE_PLACES_KEY});key='';keyInput.value='';updateStatus();}catch{configStatus.textContent='Não foi possível remover a chave.';}finally{save.disabled=remove.disabled=false;}};
 const dialog=el(doc,'dialog','settings-dialog google-places-dialog');dialog.id='googlePlacesDialog';dialog.setAttribute('aria-labelledby','googlePlacesTitle');
 const header=el(doc,'div','google-places-heading'),title=el(doc,'h2','','Buscar local'),close=el(doc,'button','icon-btn','×');title.id='googlePlacesTitle';close.type='button';close.setAttribute('aria-label','Fechar busca Google');header.append(title,close);
 const form=el(doc,'form','google-places-form'),input=el(doc,'input','google-places-query'),find=el(doc,'button','btn small','Pesquisar');input.type='search';input.placeholder='Nome do estabelecimento ou endereço';input.autocomplete='off';input.setAttribute('aria-label','Nome do local no Google Maps');find.type='submit';form.append(input,find);
 const status=el(doc,'p','muted');status.setAttribute('role','status');
 const result=el(doc,'div','google-places-results'),configure=el(doc,'button','btn ghost','Configurar Google Maps'),fallback=el(doc,'button','text-btn','Usar busca de endereços');
 configure.type=fallback.type='button';configure.hidden=true;
 dialog.append(header,form,status,configure,result,fallback);doc.body.append(dialog);
 let seq=0,timer;
 const stop=()=>{seq++;clearTimeout(timer);result.replaceChildren();active=null;find.disabled=false;};
 close.onclick=()=>dialog.close();
 fallback.onclick=()=>{const fn=active?.fallback,query=input.value.trim();dialog.close();fn?.(query);};
 dialog.addEventListener('close',()=>{if(!dialog.open)stop();});
 configure.onclick=()=>{dialog.close();if(settings){config.open=true;if(!settings.open)settings.showModal();keyInput.focus();}};
 async function search(){
  if(!active)return;const query=input.value.trim(),n=++seq,selection=active;
  clearTimeout(timer);result.replaceChildren();configure.hidden=true;find.disabled=false;
  if(!key){status.textContent='Configure uma chave do Google Maps para pesquisar estabelecimentos.';configure.hidden=false;return;}
  if(query.length<3){status.textContent='Digite pelo menos 3 caracteres.';return;}
  status.textContent='Buscando no Google Maps…';find.disabled=true;
  const current=()=>dialog.open&&seq===n&&active===selection;
  try{
   const library=await load(key);if(!current())return;
   const searchElement=new library.PlaceSearchElement(),request=new library.PlaceTextSearchRequestElement();
   searchElement.selectable=true;
   const content=doc.createElement('template');content.slot='details-item';
   content.innerHTML='<gmp-place-name></gmp-place-name><gmp-place-address></gmp-place-address>';
   const attribution=doc.createElement('gmp-place-attribution');
   searchElement.append(request,content,attribution);
   request.maxResultCount=7;request.locationBias=googleBias(selection.position);
   searchElement.addEventListener('gmp-load',()=>{if(!current())return;clearTimeout(timer);find.disabled=false;status.textContent=searchElement.places?.length?'Selecione o local correto.':'Nenhum local encontrado. Tente incluir a cidade.';});
   searchElement.addEventListener('gmp-error',()=>{if(!current())return;clearTimeout(timer);find.disabled=false;status.textContent='A busca do Google foi recusada. Confira a chave, as APIs e o faturamento.';configure.hidden=false;});
   searchElement.addEventListener('gmp-select',e=>{
    if(!current())return;
    const p=googlePlacePoint(e.place,query);if(!p){status.textContent='Este local não tem coordenadas disponíveis. Escolha outro.';return;}
    const select=selection.select;dialog.close();select(p);
   });
   result.append(searchElement);
   timer=setTimeout(()=>{if(current()){find.disabled=false;status.textContent='Google Maps demorou para responder. Tente novamente ou use a busca de endereços.';}},20000);
   // Set text last: only an explicit user search issues a billable request.
   request.textQuery=query;
  }catch(e){if(current()){clearTimeout(timer);find.disabled=false;status.textContent=e?.message||'Google Maps indisponível.';configure.hidden=true;}}
 }
 form.onsubmit=e=>{e.preventDefault();search();};
 return {ready,enabled:()=>!!key,async open(options){
  await ready;
  if(dialog.open)dialog.close();stop();active=options;input.value=String(options.query??'');status.textContent='';configure.hidden=true;dialog.showModal();
  if(key&&input.value.trim().length>=3)search();else if(!key){status.textContent='Configure o Google Maps para buscar pelo nome de empresas, lojas e outros locais.';configure.hidden=false;}else input.focus();
 }};
}
