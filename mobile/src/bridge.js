import {installMapRotationCompatibility} from './map-rotation-compat.js';
import {Capacitor,CapacitorHttp} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {Geolocation} from '@capacitor/geolocation';
import {createLocator,locationMessage} from './location.js';
const acquirePosition=createLocator(Geolocation);let addressLocation=null;
const getPosition=async()=>{const p=await acquirePosition();addressLocation={lat:p.coords.latitude,lon:p.coords.longitude,at:Date.now()};return p;};
import {deduplicateFleet} from './vehicle-identity.js';
import {boundedMap} from './transit-enhancements.js';
import {catalogApi,stopLines} from './catalog.js';
import {fetchCatalog} from './catalog-loader.js';
import {makeLive} from './live.js';
import {makeRegionalLive} from './artesp-live.js';
import {startUpdater} from './updater.js';
import {initPlanner} from './planner-ui.js';
import {resolveSptransToken} from './sptrans-config.js';
import {createAppearance} from './appearance.js';
import {prepareArrivalAlert,emitArrivalAlert} from './trip-tracking.js';
installMapRotationCompatibility(window.L);
const appearance=createAppearance(Preferences);
let catalogPromise;
const loadCatalog=()=>catalogPromise??=(fetchCatalog().catch(e=>{catalogPromise=null;throw e;}));
const tokenKey='sptrans-token';
const getToken=async()=> resolveSptransToken((await Preferences.get({key:tokenKey})).value);
const live=makeLive(CapacitorHttp,getToken,loadCatalog);
const regionalConfig=fetch('./artesp-live-config.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
const publicPositions='https://ccm.artesp.sp.gov.br/onibus/ao-vivo/posicoes/';
const regionalLive=makeRegionalLive(CapacitorHttp,async()=> (await regionalConfig).positionsUrl||publicPositions,loadCatalog,()=>Date.now(),{userAgent:navigator.userAgent,emtuPrimary:true});
const radarCache=new Map(),radarPending=new Map();
async function stopFleet(ids){
 const key=JSON.stringify([...new Set(ids.map(String))].sort()),old=radarCache.get(key);
 if(old&&Date.now()-old.at<5000)return old.data;
 if(radarPending.has(key))return radarPending.get(key);
 const work=(async()=>{
  const c=await loadCatalog(),lines=[...new Map(ids.flatMap(id=>stopLines(c,id)).map(l=>[l.id,l])).values()],sp=lines.filter(l=>(l.source||'SPTrans')==='SPTrans');
  const results=[];let available=0,spData=null;
  if(sp.length){
   const codes=[...new Set(sp.map(l=>String(l.code).trim().toUpperCase()))];
   try{spData=await live.stopFleet(ids,codes);}catch{spData={status:'UNAVAILABLE',reason:'NETWORK',vehicles:[],available:0,total:codes.length};}
   available+=spData.available;results.push(...spData.vehicles);
  }
  const regionalStops=[...new Set(ids.filter(id=>c.stops[id]?.source==='ARTESP'||String(id).startsWith('artesp:')))];
  // Use stop-scoped predictions, not the entire regional fleet (which includes
  // buses on the opposite side of the stop or already past it).
  const batches=await boundedMap(regionalStops,3,async id=>{try{return await regionalLive.arrivals(id,undefined,{allLines:true});}catch{return {status:'UNAVAILABLE',vehicles:[]};}});
  const coming=deduplicateFleet(batches.flatMap(data=>data.vehicles||[]));
  available+=new Set(coming.map(v=>v.catalogLineId)).size;
  results.push(...coming);
  const vehicles=deduplicateFleet(results),regionalOnline=batches.some(r=>r.status==='ONLINE'||r.status==='NO_PREDICTION'),regionalDegraded=batches.some(r=>r.status==='DEGRADED');
  const online=spData?.status==='ONLINE'||regionalOnline,status=online?'ONLINE':vehicles.length||spData?.status==='DEGRADED'||regionalDegraded?'DEGRADED':'UNAVAILABLE';
  const partial=!!spData?.partial||!!spData&&spData.status!=='ONLINE'||batches.some(r=>!['ONLINE','NO_PREDICTION'].includes(r.status));
  const data={vehicles,available,total:(spData?.total||0)+lines.filter(l=>l.source==='ARTESP').length,status,partial:online&&partial,...(spData?.reason?{reason:spData.reason}:{})};
  radarCache.set(key,{at:Date.now(),data});while(radarCache.size>8)radarCache.delete(radarCache.keys().next().value);return data;
 })();radarPending.set(key,work);try{return await work;}finally{radarPending.delete(key);}
}
const isLive=path=>path==='/metrics'||path==='/status'||path==='/vehicles'||path==='/official-stops'||path.endsWith('/arrivals');
window.BSO_MOBILE={
 attachMap(map,leaflet){appearance.attach(map,leaflet);},
 setMapKey(value){appearance.setKey(value);},
 async api(path,p={}){if(/^\/stops\/artesp(?:%3A|:)/i.test(path)&&path.endsWith('/arrivals'))return regionalLive.arrivals(decodeURIComponent(path.split('/')[2]),p.lineId,{allLines:p.allLines===true});if(/^\/stops\/osasco(?:%3A|:)/i.test(path)&&path.endsWith('/arrivals'))return {source:'Osasco',status:'SCHEDULE_ONLY',arrivals:[]};if(path==='/vehicles'&&p.lineId?.startsWith('artesp:'))return regionalLive.api(p);if(path==='/vehicles'&&p.lineId?.startsWith('osasco:'))return {status:'SCHEDULE_ONLY',vehicles:[]};if(isLive(path))return live.api(path,p);return catalogApi(await loadCatalog(),path,p);},
 stopFleet,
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

 // Discard the retired traffic module's read history only.
 try{localStorage.removeItem('bso.traffic.read.v1');}catch{}
 // Remove the retired Google Places credential only; retain other preferences.
 Preferences.remove({key:'google-places-ui-key'}).catch(()=>{});
 appearance.start();
 initPlanner(loadCatalog,getToken);
 if(Capacitor.isNativePlatform())startUpdater({loadCatalog}).catch(e=>{console.error('BSO OTA initialization',e);const status=document.getElementById('updateStatus');if(status)status.textContent='Não foi possível iniciar o atualizador. Reinicie o aplicativo ou instale o APK oficial mais recente.';});
 if(!Capacitor.isNativePlatform()){msg.textContent='Execute o aplicativo em um dispositivo nativo.';dialog.showModal();}
});
