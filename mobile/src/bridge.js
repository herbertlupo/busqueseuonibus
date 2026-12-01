import {Capacitor,CapacitorHttp} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {Geolocation} from '@capacitor/geolocation';
import {createLocator,locationMessage} from './location.js';
const getPosition=createLocator(Geolocation);
import {catalogApi} from './catalog.js';
import {fetchCatalog} from './catalog-loader.js';
import {makeLive} from './live.js';
import {makeRegionalLive} from './artesp-live.js';
import {startUpdater} from './updater.js';
import {initPlanner} from './planner-ui.js';
import {resolveSptransToken} from './sptrans-config.js';
import {createAppearance} from './appearance.js';
import {prepareArrivalAlert,emitArrivalAlert} from './trip-tracking.js';
const appearance=createAppearance(Preferences);
let catalogPromise;
const loadCatalog=()=>catalogPromise??=(fetchCatalog().catch(e=>{catalogPromise=null;throw e;}));
const tokenKey='sptrans-token';
const getToken=async()=> resolveSptransToken((await Preferences.get({key:tokenKey})).value);
const live=makeLive(CapacitorHttp,getToken,loadCatalog);
const regionalConfig=fetch('./artesp-live-config.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
const regionalKey='artesp-gps-test';
const publicPositions='https://ccm.artesp.sp.gov.br/onibus/ao-vivo/posicoes/';
const regionalEnabled=async()=> (await Preferences.get({key:regionalKey})).value==='1';
const regionalLive=makeRegionalLive(CapacitorHttp,async()=> (await regionalConfig).positionsUrl||(await regionalEnabled()?publicPositions:''),loadCatalog,()=>Date.now(),{userAgent:navigator.userAgent});
async function renderRegionalSetting(){
 const button=document.getElementById('regionalGpsToggle'),status=document.getElementById('regionalGpsStatus');
 const configured=Boolean((await regionalConfig).positionsUrl),enabled=await regionalEnabled();
 button.disabled=configured;button.setAttribute('aria-pressed',String(configured||enabled));
 button.textContent=configured?'GPS configurado pelo build':enabled?'Desativar teste GPS EMTU':'Ativar teste GPS EMTU';
 status.textContent=configured?'Fonte configurada na compilação.':enabled?'Teste ativado neste aparelho.':'Teste desativado. Sem consumo automático.';
}
const isLive=path=>path==='/status'||path==='/vehicles'||path==='/official-stops'||path.endsWith('/arrivals');
window.BSO_MOBILE={
 attachMap(map,leaflet){appearance.attach(map,leaflet);},
 setMapKey(value){appearance.setKey(value);},
 async api(path,p={}){if(/^\/stops\/artesp(?:%3A|:)/i.test(path)&&path.endsWith('/arrivals'))return regionalLive.arrivals(decodeURIComponent(path.split('/')[2]),p.lineId);if(/^\/stops\/osasco(?:%3A|:)/i.test(path)&&path.endsWith('/arrivals'))return {source:'Osasco',status:'SCHEDULE_ONLY',arrivals:[]};if(path==='/vehicles'&&p.lineId?.startsWith('artesp:'))return regionalLive.api(p);if(path==='/vehicles'&&p.lineId?.startsWith('osasco:'))return {status:'SCHEDULE_ONLY',vehicles:[]};if(isLive(path))return live.api(path,p);return catalogApi(await loadCatalog(),path,p);},
 getPosition,
 locationMessage,
 prepareArrivalAlert,emitArrivalAlert,
 async locate(success,fail){let p;try{p=await getPosition();}catch(e){fail(e);return;}try{success(p);}catch(e){console.error('BSO location map',e);fail(Object.assign(new Error('Falha ao exibir posição no mapa'),{code:'BSO_MAP_RENDER'}));}},
 async settings(){
  const dialog=document.getElementById('mobileSettings');
  await renderRegionalSetting();if(!dialog.open)dialog.showModal();
 },
};
document.addEventListener('DOMContentLoaded',async()=>{
 const msg=document.getElementById('mobileStatus'),dialog=document.getElementById('mobileSettings');
 document.querySelectorAll('[data-mobile-settings]').forEach(b=>b.addEventListener('click',()=>window.BSO_MOBILE.settings()));

 const regionalButton=document.getElementById('regionalGpsToggle');
 regionalButton?.addEventListener('click',async()=>{
  regionalButton.disabled=true;
  try{await Preferences.set({key:regionalKey,value:(await regionalEnabled())?'0':'1'});await renderRegionalSetting();window.dispatchEvent(new Event('bso:regional-config'));}
  catch{regionalButton.disabled=false;document.getElementById('regionalGpsStatus').textContent='Não foi possível salvar.';}
 });
 appearance.start();
 initPlanner(loadCatalog,getToken);
 if(Capacitor.isNativePlatform())startUpdater({loadCatalog}).catch(e=>{console.error('BSO OTA initialization',e);const status=document.getElementById('updateStatus');if(status)status.textContent='Não foi possível iniciar o atualizador. Reinicie o aplicativo ou instale o APK oficial mais recente.';});
 if(!Capacitor.isNativePlatform()){msg.textContent='Execute o aplicativo em um dispositivo nativo.';dialog.showModal();}
});
