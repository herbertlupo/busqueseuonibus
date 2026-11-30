import {Capacitor,CapacitorHttp,CapacitorCookies} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {Geolocation} from '@capacitor/geolocation';
import {catalogApi} from './catalog.js';
import {fetchCatalog} from './catalog-loader.js';
import {makeLive} from './live.js';
import {startUpdater} from './updater.js';
import {initPlanner} from './planner-ui.js';
import {resolveSptransToken} from './sptrans-config.js';
import {createAppearance} from './appearance.js';
const appearance=createAppearance(Preferences);
let catalogPromise;
const loadCatalog=()=>catalogPromise??=(fetchCatalog().catch(e=>{catalogPromise=null;throw e;}));
const tokenKey='sptrans-token';
const getToken=async()=> resolveSptransToken((await Preferences.get({key:tokenKey})).value);
const live=makeLive(CapacitorHttp,getToken,loadCatalog);
const isLive=path=>path==='/status'||path==='/vehicles'||path==='/official-stops'||path.endsWith('/arrivals');
window.BSO_MOBILE={
 attachMap(map,leaflet){appearance.attach(map,leaflet);},
 setMapKey(value){appearance.setKey(value);},
 async api(path,p){if(isLive(path))return live.api(path,p);return catalogApi(await loadCatalog(),path,p);},
 async locate(success,fail,options){try{const perm=await Geolocation.requestPermissions();if(perm.location!=='granted'&&perm.coarseLocation!=='granted')throw Error('Permissão negada');const p=await Geolocation.getCurrentPosition(options);success(p);}catch(e){fail(e);}},
 async settings(){
  const dialog=document.getElementById('mobileSettings'),input=document.getElementById('mobileToken'),msg=document.getElementById('mobileStatus');
  input.value=await getToken();msg.textContent='';if(!dialog.open)dialog.showModal();
 },
};
document.addEventListener('DOMContentLoaded',async()=>{
 const form=document.getElementById('mobileTokenForm'),msg=document.getElementById('mobileStatus'),dialog=document.getElementById('mobileSettings');
 document.querySelectorAll('[data-mobile-settings]').forEach(b=>b.addEventListener('click',()=>window.BSO_MOBILE.settings()));
 form.addEventListener('submit',async e=>{
  e.preventDefault();const button=form.querySelector('button[type=submit]');button.disabled=true;
  try{
   const token=document.getElementById('mobileToken').value.trim();
   if(!token){msg.textContent='Informe a chave SPTrans.';return;}
   await Preferences.set({key:tokenKey,value:token});live.reset();
   try{await CapacitorCookies.clearCookies({url:'https://api.olhovivo.sptrans.com.br'});}catch{}
   const r=await live.api('/status');msg.textContent=r.olhoVivo==='ONLINE'?'Conectado à SPTrans.':r.olhoVivo==='AUTH_FAILED'?'Chave recusada pela SPTrans.':'Não foi possível conectar. Verifique a internet e tente novamente.';
   if(r.olhoVivo==='ONLINE'){dialog.close();window.location.reload();}
  }catch{msg.textContent='Erro ao salvar a configuração.';}finally{button.disabled=false;}
 });
 appearance.start();
 initPlanner(loadCatalog);
 if(Capacitor.isNativePlatform())startUpdater({loadCatalog}).catch(()=>{});
 if(!Capacitor.isNativePlatform()){msg.textContent='Execute o aplicativo em um dispositivo nativo.';dialog.showModal();}
 else if(!(await getToken()))window.BSO_MOBILE.settings();
});
