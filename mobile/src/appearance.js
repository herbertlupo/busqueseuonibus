import {DEFAULT_GEOAPIFY_KEY,normalizeGeoKey} from './geoapify.js';
const modes=['auto','light','dark'];
export function resolveTheme(mode,hour=new Date().getHours()){
 if(mode==='light'||mode==='dark')return mode;
 return hour>=18||hour<6?'dark':'light';
}
const dayUrl='https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const osm='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const geo='Powered by <a href="https://www.geoapify.com/">Geoapify</a> | &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> | '+osm;
const storageKey='bso.appearance';
function installCreditToggle(map){map.attributionControl?.setPrefix(false);}

export function createAppearance(Preferences){
 let navigating=false,mode='auto',key=DEFAULT_GEOAPIFY_KEY,map=null,L=null,layer=null,active=null,interval=null;
 try{const saved=localStorage.getItem(storageKey);if(modes.includes(saved))mode=saved;}catch{}
 function mapTheme(theme){
  if(!map)return;
  const id=theme+':'+key+':'+navigating;
  if(active===id)return;
  active=id;
  if(layer)map.removeLayer(layer);
  const container=map.getContainer();container.classList.remove('night-fallback');
  const dark=theme==='dark';
  const url=key?'https://maps.geoapify.com/v1/tile/'+(dark?'dark-matter':navigating?'osm-bright':'positron')+'/{z}/{x}/{y}.png?apiKey='+encodeURIComponent(key):dayUrl;
  const next=L.tileLayer(url,{maxZoom:19,attribution:key?geo:osm,zIndex:0});
  layer=next;
  if(key){
   let failures=0,loaded=0;
   next.on('tileload',()=>{loaded++;failures=0;});
   next.on('tileerror',()=>{
    if(layer!==next||loaded>0||++failures<3)return;
    map.removeLayer(next);if(dark)container.classList.add('night-fallback');
    layer=L.tileLayer(dayUrl,{maxZoom:19,attribution:osm,zIndex:0}).addTo(map);
   });
  }
  next.addTo(map);
 }
 function apply(){
  const theme=resolveTheme(mode);
  document.documentElement.dataset.appearance=theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#172127':'#174b65');
  const select=document.getElementById('appearanceMode'),label=document.getElementById('appearanceStatus');
  if(select)select.value=mode;
  if(label)label.textContent=theme==='dark'?'Modo noturno ativo':'Modo claro ativo';
  mapTheme(theme);
 }
 function setMode(value){if(!modes.includes(value))return;mode=value;try{localStorage.setItem(storageKey,mode);}catch{}apply();}
 function setKey(value){key=normalizeGeoKey(value)||DEFAULT_GEOAPIFY_KEY;apply();}
 function start(){
  const select=document.getElementById('appearanceMode');
  if(select)select.onchange=()=>setMode(select.value);
  apply();
  if(interval===null)interval=setInterval(apply,30000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')apply();});
  window.addEventListener('focus',apply);
  window.addEventListener('bso:navigation-map',e=>{const next=e.detail?.active===true;if(next!==navigating){navigating=next;apply();}});
  Preferences.get({key:'geoapify-key'}).then(r=>setKey(r.value)).catch(()=>{});
 }
 apply();
 return {attach(m,leaflet){map=m;L=leaflet;installCreditToggle(map,L);active=null;apply();},start,setKey};
}
