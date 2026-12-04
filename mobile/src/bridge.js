import {Capacitor,CapacitorHttp} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {Geolocation} from '@capacitor/geolocation';
import {createLocator,locationMessage} from './location.js';
const acquirePosition=createLocator(Geolocation);let addressLocation=null;
const getPosition=async()=>{const p=await acquirePosition();addressLocation={lat:p.coords.latitude,lon:p.coords.longitude,at:Date.now()};return p;};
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
const publicPositions='https://ccm.artesp.sp.gov.br/onibus/ao-vivo/posicoes/';
const regionalLive=makeRegionalLive(CapacitorHttp,async()=> (await regionalConfig).positionsUrl||publicPositions,loadCatalog,()=>Date.now(),{userAgent:navigator.userAgent,emtuPrimary:true});
const isLive=path=>path==='/metrics'||path==='/status'||path==='/vehicles'||path==='/official-stops'||path.endsWith('/arrivals');
window.BSO_MOBILE={
 attachMap(map,leaflet){appearance.attach(map,leaflet);},
 setMapKey(value){appearance.setKey(value);},
 async api(path,p={}){if(/^\/stops\/artesp(?:%3A|:)/i.test(path)&&path.endsWith('/arrivals'))return regionalLive.arrivals(decodeURIComponent(path.split('/')[2]),p.lineId,{allLines:p.allLines===true});if(/^\/stops\/osasco(?:%3A|:)/i.test(path)&&path.endsWith('/arrivals'))return {source:'Osasco',status:'SCHEDULE_ONLY',arrivals:[]};if(path==='/vehicles'&&p.lineId?.startsWith('artesp:'))return regionalLive.api(p);if(path==='/vehicles'&&p.lineId?.startsWith('osasco:'))return {status:'SCHEDULE_ONLY',vehicles:[]};if(isLive(path))return live.api(path,p);return catalogApi(await loadCatalog(),path,p);},
 getPosition,
 addressPosition:()=>addressLocation&&Date.now()-addressLocation.at<1800000?addressLocation:null,
 locationMessage,
 prepareArrivalAlert,emitArrivalAlert,
 async locate(success,fail){let p;try{p=await getPosition();}catch(e){fail(e);return;}try{success(p);}catch(e){console.error('BSO location map',e);fail(Object.assign(new Error('Falha ao exibir posição no mapa'),{code:'BSO_MAP_RENDER'}));}},
 async settings(){
  const dialog=document.getElementById('mobileSettings');
  if(!dialog.open)dialog.showModal();
 },
};
document.addEventListener('DOMContentLoaded',async()=>{
 const msg=document.getElementById('mobileStatus'),dialog=document.getElementById('mobileSettings');
 document.querySelectorAll('[data-mobile-settings]').forEach(b=>b.addEventListener('click',()=>window.BSO_MOBILE.settings()));

 appearance.start();
 initPlanner(loadCatalog,getToken);
 if(Capacitor.isNativePlatform())startUpdater({loadCatalog}).catch(e=>{console.error('BSO OTA initialization',e);const status=document.getElementById('updateStatus');if(status)status.textContent='Não foi possível iniciar o atualizador. Reinicie o aplicativo ou instale o APK oficial mais recente.';});
 if(!Capacitor.isNativePlatform()){msg.textContent='Execute o aplicativo em um dispositivo nativo.';dialog.showModal();}
});
