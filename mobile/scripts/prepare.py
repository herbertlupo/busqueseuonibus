import pathlib, shutil, re, gzip, hashlib
from catalog import generate
from regional_catalog import augment, download
import os, json
from update_metadata import write_metadata
from redesign import redesign_html, redesign_app
ROOT=pathlib.Path(__file__).resolve().parents[2]
MOBILE=ROOT/'mobile'
WWW=MOBILE/'www'
STATIC=ROOT/'src/main/resources/static'
if WWW.exists(): shutil.rmtree(WWW)
shutil.copytree(STATIC,WWW)
(WWW/'artesp-live-config.json').write_text(json.dumps({'positionsUrl':os.environ.get('BSO_ARTESP_POSITIONS_URL','').strip()}),encoding='utf-8')
catalog_path=WWW/'catalog.json'
generate(ROOT/'data/gtfs.zip',catalog_path)
regional_path=pathlib.Path(os.environ.get('BSO_ARTESP_GTFS',str(ROOT/'data/artesp.zip')))
if regional_path.exists() or os.environ.get('BSO_INCLUDE_ARTESP')=='1':
    download(regional_path)
    augment(catalog_path,regional_path,ROOT/'data/osasco.zip')
packed=WWW/'catalog.bin'
with catalog_path.open('rb') as source, packed.open('wb') as target:
    with gzip.GzipFile(filename='',mode='wb',fileobj=target,compresslevel=9,mtime=0) as compressed:
        shutil.copyfileobj(source,compressed)
def digest(stream):
    h=hashlib.sha256()
    for chunk in iter(lambda:stream.read(1024*1024),b''):
        h.update(chunk)
    return h.hexdigest()
with catalog_path.open('rb') as original, gzip.open(packed,'rb') as restored:
    if digest(original)!=digest(restored):
        raise RuntimeError('Catálogo comprimido difere do original')
print(f'Catálogo no dispositivo: {catalog_path.stat().st_size/1048576:.2f} MiB -> {packed.stat().st_size/1048576:.2f} MiB (gzip, sem perda)')
catalog_path.unlink()
write_metadata(MOBILE,WWW)
leaflet=MOBILE/'node_modules/leaflet/dist'
vendor=WWW/'vendor/leaflet'
vendor.mkdir(parents=True,exist_ok=True)
for name in ('leaflet.js','leaflet.css'):
    shutil.copy2(leaflet/name,vendor/name)
shutil.copytree(leaflet/'images',vendor/'images')
rotate=MOBILE/'node_modules/@tomickigrzegorz/leaflet-rotate'
shutil.copy2(rotate/'dist/leaflet-rotate.umd.min.js',vendor/'leaflet-rotate.js')
shutil.copy2(rotate/'dist/leaflet-rotate.css',vendor/'leaflet-rotate.css')
shutil.copy2(rotate/'LICENSE',vendor/'leaflet-rotate.LICENSE')

p=WWW/'index.html'
html=p.read_text(encoding='utf-8')
html=re.sub(r'<link[^>]*href="https://unpkg.com/leaflet[^>]*>', '<link rel="stylesheet" href="/vendor/leaflet/leaflet.css"><link rel="stylesheet" href="/vendor/leaflet/leaflet-rotate.css">',html)
html=re.sub(r'<script[^>]*src="https://unpkg.com/leaflet[^>]*></script>', '<script defer src="/vendor/leaflet/leaflet.js"></script><script defer src="/vendor/leaflet/leaflet-rotate.js"></script>',html)
html=html.replace('<script defer src="/app.js"></script>','<script defer src="/mobile.js"></script>\n  <script defer src="/app.js"></script>')
html=html.replace('</body>','''<dialog id="mobileSettings" style="max-width:90vw;border:1px solid #cbd5e1;border-radius:16px;padding:20px;color:#163c6a">
<h2>Configurações</h2><p id="mobileStatus" role="status"></p>
<button type="button" class="btn ghost" onclick="this.closest('dialog').close()">Fechar</button>
<hr><section aria-label="Aparência"><h3>Aparência</h3><label for="appearanceMode">Tema do mapa e do aplicativo</label><select id="appearanceMode" class="appearance-select"><option value="auto">Automático · 18h às 6h</option><option value="light">Sempre claro</option><option value="dark">Sempre escuro</option></select><p id="appearanceStatus" role="status"></p></section>
<hr><section aria-label="Atualizações"><h3>Atualizações</h3><p id="updateStatus" role="status"></p>
<button type="button" id="checkUpdate" class="btn ghost">Verificar atualizações</button>
<button type="button" id="applyUpdate" class="btn" hidden>Atualizar agora</button>
<div id="updateProgress" class="update-progress" hidden><div class="update-progress-head"><span id="updateProgressStage" role="status"></span><span id="updateProgressAmount"></span></div><progress id="updateProgressBar" max="100" aria-label="Progresso da atualização"></progress><small>Mantenha o aplicativo aberto.</small></div>
</section><hr><details class="about-app"><summary><span class="about-icon" aria-hidden="true">i</span> Sobre o aplicativo</summary><div class="about-card"><strong>Busque Seu Ônibus</strong><p id="updateVersion">Versão do aplicativo</p><p>Desenvolvido por LupoTec</p></div></details></dialog>
<dialog id="updatePrompt" class="settings-dialog update-prompt" aria-labelledby="updatePromptTitle"><h2 id="updatePromptTitle">Nova atualização disponível</h2><p id="promptVersion"></p><p id="promptStatus" role="status">Atualize para receber as melhorias.</p><div id="promptProgress" class="update-progress" hidden><div class="update-progress-head"><span id="promptStage" role="status"></span><span id="promptAmount"></span></div><progress id="promptBar" max="100" aria-label="Progresso da atualização"></progress></div><div class="update-prompt-actions"><button type="button" id="promptApply" class="btn full">Atualizar agora</button><button type="button" id="promptLater" class="btn ghost full">Agora não</button></div></dialog>
<dialog id="tripPlanner" class="trip-dialog" aria-label="Planejar trajeto">
<form id="tripForm" class="query-form">
<div class="query-field query-origin"><div class="trip-form-head"><label for="originAddress"><span class="query-dot origin"></span> Origem</label><button id="tripSwap" type="button" class="text-btn swap-action" aria-label="Inverter origem e destino">⇅ Inverter</button></div><div class="trip-input"><input id="originAddress" type="search" placeholder="Rua, número ou local" autocomplete="off" enterkeyhint="search" required><button type="button" id="originFind" class="btn ghost small" aria-label="Buscar origem">Buscar</button></div><div id="originChoices"></div>
<div class="trip-actions"><button type="button" id="tripGps" class="btn ghost small">◎ Minha localização</button><button type="button" id="showOriginMap" class="text-btn" hidden>Ver no mapa ›</button></div></div>
<div class="query-field query-destination"><label for="destAddress"><span class="query-dot destination"></span> Destino</label><div class="trip-input"><input id="destAddress" type="search" placeholder="Rua, número ou local" autocomplete="off" enterkeyhint="search" required><button type="button" id="destFind" class="btn ghost small" aria-label="Buscar destino">Buscar</button></div><div id="destChoices"></div><div class="trip-actions"><button type="button" id="showDestMap" class="text-btn" hidden>Ver no mapa ›</button></div></div>
<button type="submit" id="tripCalculate" class="btn full">Buscar trajetos <span aria-hidden="true">→</span></button>

</form><div id="journeyControls" class="journey-controls" hidden><div class="journey-controls-head"><h2 id="journeyControlsTitle">Escolha seu trajeto</h2><button id="journeyRefresh" type="button" class="text-btn">↻ Atualizar</button></div><div class="journey-filter"><span id="journeyCount"></span><label for="journeySort" class="journey-sort-label">Ordenar</label><select id="journeySort"><option value="recommended">Recomendado</option><option value="fastest">Mais rápido</option><option value="walk">Menos caminhada</option><option value="transfers">Menos baldeações</option></select></div></div><p id="tripMessage" role="status" class="muted"></p><button id="startTrip" type="button" class="btn full start-trip" hidden>▶ Iniciar viagem</button><div id="tripResults"></div>
</dialog>
<section id="tripInlineProgress" class="trip-inline-progress trip-stops-sheet" aria-label="Paradas do trajeto" hidden><div class="trip-sheet-heading"><h3>Paradas do trajeto</h3><button id="closeTripStops" type="button" class="icon-btn" aria-label="Recolher paradas">×</button></div><div id="tripInlineCount"></div><progress id="tripInlineBar" max="1" value="0" aria-label="Progresso das paradas"></progress><p id="tripInlineInstruction"></p><p id="tripInlineMessage" role="status" class="muted"></p><ol id="tripInlineStops" class="trip-live-stops"></ol><button id="tripInlineAdvance" type="button" class="btn full" hidden></button></section><div id="activeTripFooter" class="active-trip-footer" hidden><button id="activeTripBanner" type="button" class="active-trip-banner" aria-controls="tripInlineProgress" aria-expanded="false" hidden><span class="active-trip-dot"></span><span id="activeTripText"><strong id="activeTripLine">Viagem em andamento</strong><small id="activeTripRemaining" hidden></small></span><span id="activeTripChevron" aria-hidden="true">⌃</span></button><button id="cancelTrip" type="button" class="trip-cancel" aria-label="Encerrar viagem">Encerrar</button></div><div id="updateBanner" hidden role="status" style="position:fixed;bottom:calc(12px + env(safe-area-inset-bottom));left:12px;right:12px;z-index:3000;background:#163c6a;color:white;padding:12px;border-radius:12px;box-shadow:0 4px 15px #0003"><span id="updateBannerText"></span> <button type="button" id="openUpdate" class="btn ghost small">Ver atualização</button></div></body>''')
html=html.replace('<button id="near"','<button type="button" class="btn ghost" data-trip-planner>Planejar trajeto</button> <button id="near"',1)
html=re.sub(r'<footer class="landing-foot">.*?</footer>','',html,count=1,flags=re.S)
html=html.replace('<span id="health">','<span id="health">')
html=html.replace('<div class="quick">','<div class="quick"><button type="button" class="btn ghost small" data-mobile-settings>Configurações</button><button type="button" class="btn ghost small" data-trip-planner>De → Para</button>',1)
html=redesign_html(html)
html=html.replace('<button type="button" id="mapLocate"', '<div id="walkingNav" class="walking-nav" role="status" hidden><span id="navManeuver" class="nav-maneuver" aria-hidden="true"></span><div class="nav-instruction"><strong id="walkingNavTitle"></strong><span id="walkingNavTarget"></span><b id="walkingNavDetail"></b></div></div><button type="button" id="mapOverview" class="map-overview" aria-label="Ver trajeto completo" hidden>Trajeto completo</button><button type="button" id="mapLocate"',1)
p.write_text(html,encoding='utf-8')
shutil.copyfile(MOBILE/'src/redesign.css',WWW/'redesign.css')
p=WWW/'app.js'
app=p.read_text(encoding='utf-8')
def replace(old,new):
    global app
    if old not in app: raise RuntimeError('Frontend incompatível: '+old[:80])
    app=app.replace(old,new,1)
replace('const api = async (path, params = {}) => {','const api = async (path, params = {}) => {\n  if(window.BSO_MOBILE) return repairTransitPayload(await window.BSO_MOBILE.api(path,params));')
replace('if (!navigator.geolocation)', 'if (!window.BSO_MOBILE && !navigator.geolocation)')
replace('navigator.geolocation.getCurrentPosition(p => {','(window.BSO_MOBILE ? window.BSO_MOBILE.locate : navigator.geolocation.getCurrentPosition.bind(navigator.geolocation))(p => {')
replace("    notice('Localização encontrada.');\n  }, () => {\n    notice('Localização não autorizada. Navegue pelo mapa manualmente.', 'warn');", "    const approximate=p.coords.accuracy>150;\n    notice(approximate?'Localização aproximada (±'+Math.round(p.coords.accuracy)+' m).':'',approximate?'warn':'info');\n  }, e => {\n    notice(window.BSO_MOBILE?.locationMessage(e)||'Não foi possível obter a localização.', 'warn');")
replace("map = L.map('map', { preferCanvas: true, zoomControl: false })","map = L.map('map', { preferCanvas: true, zoomControl: false, rotate:true, touchRotate:true, dragRotate:true, shiftKeyRotate:true, rotateControl:{position:'topleft',behavior:'reset',closeOnZeroBearing:false} })")
replace("  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {","  if(window.BSO_MOBILE?.attachMap)window.BSO_MOBILE.attachMap(map,L);\n  else L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {")
replace("if ('serviceWorker' in navigator && window.isSecureContext)", "if (!window.BSO_MOBILE && 'serviceWorker' in navigator && window.isSecureContext)")
app += '''
let journeyFocus=new Map();
let passengerLayer=null,passengerDot=null,passengerAccuracy=null,passengerPoint=null;
let followPassenger=true,followMap=null,cameraMoving=false,passengerPosition=null,passengerCourse=null,passengerCoursePosition=null,courseTracker=null,cameraHeading=null,cameraHasFix=false,tripFleetLayer=null,tripFleetKey='',journeyMapPlan=null,journeyLegLayers=[],journeyWalkLayers=[],journeyDots=[],tripMapState=null,routeGuidanceBearing=null,walkingGuidance=null,busGuidance=null,navMapActive=false;
let passengerMotion=null,passengerVisualHeading=null,passengerFrame=null,cameraFrame=null,cameraPan=false,passengerRendered=null,accuracyRadius=null,accuracyPoint=null,journeyMatches=new WeakMap(),navigationMemo=null;
const animNow=()=>typeof performance!=='undefined'?performance.now():Date.now();
const requestFrame=fn=>typeof requestAnimationFrame==='function'?requestAnimationFrame(fn):null;
const cancelFrame=id=>{if(id!=null&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(id);};
const tripMapVisible=()=>$('explore').classList.contains('show-route');
function onNavigationMap(){return tripMapVisible()&&!!tripMapState?.active&&window.BSO_IS_ACTIVE_JOURNEY_MAP?.(tripMapState.plan);}
function setFollowPassenger(value){
  followPassenger=value;
  if(!value){cancelPassengerCamera();cameraHeading=null;}
  const b=$('mapLocate');if(b){b.setAttribute('aria-pressed',String(value));b.title=value?'Seguindo sua localização':'Voltar à minha localização';b.setAttribute('aria-label',b.title);}
  $('explore').classList.toggle('navigation-free',!value&&onNavigationMap());
  if(passengerRendered)paintPassenger(passengerRendered);
}
// Use the map's native transform animation for panning. The pinned rotation
// plugin commits an existing pan (reprojects all layers) on each bearing
// change, so rotation and pan must not run at the same time.
function cancelPassengerCamera(){
  cancelFrame(cameraFrame);cameraFrame=null;
  map?.stopHeadingUp?.();
  if(cameraPan){cameraPan=false;map?.stop?.();}
}
function movePassengerCamera(focus=false){
  if(!map||!passengerPoint||!followPassenger||!onNavigationMap())return;
  const nav=window.BSO_LIVE_NAVIGATION;
  const q=passengerPosition?.coords,accurate=q&&q.accuracy<=35;
  const measured=accurate?passengerVisualHeading:null;
  const delta=(a,b)=>Math.abs(((b-a+540)%360)-180);
  const initial=focus||!cameraHasFix;
  if(initial){cancelPassengerCamera();cameraHeading=null;}
  // Keep the last stable view through intermittent direction/accuracy loss.
  if(Number.isFinite(measured)&&(cameraHeading==null||delta(cameraHeading,measured)>=8)){
    if(cameraPan){cameraPan=false;map.stop?.();}
    cameraHeading=measured;map.setHeading?.(measured,{ease:.16,deadzone:1.5});
  }
  if(!initial&&!accurate){cancelFrame(cameraFrame);cameraFrame=null;return;}
  function target(zoom){
    const lead=nav?.cameraLeadPixels(map.getSize().y,cameraHeading)||0,offset=nav?.cameraWorldOffset(cameraHeading,lead)||[0,0];
    return map.unproject(map.project(passengerPoint,zoom).add(offset),zoom);
  }
  if(initial){
    cameraMoving=true;try{
      const walking=['waiting','walking'].includes(tripMapState.phase),zoom=walking?18:17;
      map.invalidateSize({pan:false});map.setView(target(zoom),zoom,{animate:false});cameraHasFix=true;
    }finally{cameraMoving=false;}
    return;
  }
  cancelFrame(cameraFrame);cameraFrame=null;
  const deadline=animNow()+1200;
  function panWhenReady(){
    cameraFrame=null;
    if(!followPassenger||!onNavigationMap()||!passengerPoint)return;
    if(Number.isFinite(cameraHeading)&&typeof map.getBearing==='function'&&delta(map.getBearing(),-cameraHeading)>.001&&typeof requestAnimationFrame==='function'){
      if(animNow()<deadline){cameraFrame=requestFrame(panWhenReady);return;}
      // A suspended/interrupted rotation must not block the camera forever.
      map.stopHeadingUp?.();cameraHeading=((360-map.getBearing())%360+360)%360;
    }
    const center=target(map.getZoom());
    if(map.distance(map.getCenter(),center)<2)return;
    cameraMoving=true;try{
      map.panTo(center,{animate:true,duration:Math.max(.18,(passengerMotion?.duration()||420)/1000),easeLinearity:.65});
      cameraPan=map._panAnim?!!map._panAnim._inProgress:true;
    }finally{cameraMoving=false;}
  }
  panWhenReady();
}
function attachJourneyCamera(){
  if(!map||followMap===map)return;followMap=map;
  const manual=()=>{if(onNavigationMap()&&!cameraMoving)setFollowPassenger(false);};
  map.on('dragstart zoomstart rotatestart autopanstart',manual);
  map.on('moveend',()=>{cameraPan=false;});
  const container=map.getContainer();
  container.addEventListener('touchstart',e=>{if(e.touches.length>1)manual();},{passive:true});
  container.addEventListener('wheel',manual,{passive:true});
  container.addEventListener('click',e=>{if(e.target.closest?.('.leaflet-control-rotate'))manual();},true);
}
function syncNavigationMap(){
  const active=onNavigationMap(),btn=$('mapOverview');
  if(btn)btn.hidden=!active;
  if(active!==navMapActive){navMapActive=active;window.dispatchEvent(new CustomEvent('bso:navigation-map',{detail:{active}}));}
  if(!active){cancelPassengerCamera();cameraHeading=null;$('explore').classList.remove('navigation-free');}
}
const overview=$('mapOverview');if(overview)overview.onclick=()=>{
  if(!map||!onNavigationMap())return;
  setFollowPassenger(false);map.touchGestures?._stopRotateInertia?.();map.stopHeadingUp?.();map.setBearing?.(0);
  const box=L.latLngBounds([]);for(const leg of journeyLegLayers)for(const p of leg.points)box.extend(p);for(const layer of journeyFocus.values()){if(layer.getBounds){const b=layer.getBounds();if(b.isValid())box.extend(b);}else if(layer.getLatLng)box.extend(layer.getLatLng());}
  if(passengerPoint)box.extend(passengerPoint);if(box.isValid()){map.invalidateSize({pan:false});map.fitBounds(box,{padding:[35,70],maxZoom:17,animate:false});}
};
window.BSO_RESIZE_TRIP_MAP=()=>{if(!map)return;map.invalidateSize({pan:false});movePassengerCamera();};
if(typeof ResizeObserver!=='undefined'){const area=$('mapa');if(area)new ResizeObserver(()=>{if(tripMapVisible())window.BSO_RESIZE_TRIP_MAP();}).observe(area);}
window.BSO_IS_ACTIVE_JOURNEY_MAP=p=>{
  if(!journeyMapPlan||!Array.isArray(p?.legs))return false;
  if(p===journeyMapPlan)return true;
  if(journeyMatches.has(p))return journeyMatches.get(p);
  const matches=journeyMapPlan.legs.length===p.legs.length&&journeyMapPlan.legs.every((l,i)=>l.line===p.legs[i].line&&l.stops.length===p.legs[i].stops.length&&l.stops.every((s,j)=>s.lat===p.legs[i].stops[j].lat&&s.lon===p.legs[i].stops[j].lon));
  journeyMatches.set(p,matches);return matches;
};
// Stop dots sit above the route, below bus/location icons.
function styleJourneyStop(d){
  const style={color:d.passed?'#71818a':d.color,fillColor:d.passed?'#9ca8ae':d.next?d.color:'#fff',weight:d.next?3:2.2,radius:d.next?6:4.5};
  const key=[style.color,style.fillColor,style.weight,style.radius].join('/');
  if(d.styleKey!==key){d.styleKey=key;const {radius,...paint}=style;d.dot.setStyle(paint);d.dot.setRadius(radius);}
}
const tripBusGlyph='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14M8 18v3m8-3v3M8 15h1m6 0h1"/></svg>';
window.BSO_TRIP_PROGRESS=s=>{
  const wasActive=!!tripMapState?.active,oldPhase=tripMapState?.phase,oldLeg=tripMapState?.legIndex;
  tripMapState=s?.active?s:null;
  if(!wasActive&&tripMapState){setFollowPassenger(true);cameraHasFix=false;attachJourneyCamera();}
  syncNavigationMap();
  $('explore').classList.toggle('trip-tracking',!!tripMapState);
  if(!tripMapState){setFollowPassenger(true);cameraHasFix=false;map?.stopHeadingUp?.();cameraHeading=null;}
  updateWalkingNavigation();
  if(!journeyMapPlan||!journeyLegLayers.length)return;
  renderNavigationLegs();
  if(onNavigationMap()&&followPassenger&&(oldPhase!==s.phase||oldLeg!==s.legIndex))movePassengerCamera();
};
function renderNavigationLegs(){
  if(!journeyMapPlan)return;
  const s=tripMapState;
  const matches=!!s&&window.BSO_IS_ACTIVE_JOURNEY_MAP(s.plan),active=onNavigationMap();
  const reached=(i)=>!matches?-1:s.phase==='walking'||i<s.legIndex?journeyMapPlan.legs[i].stops.length-1:i!==s.legIndex||s.phase==='waiting'?-1:s.phase==='alight'?journeyMapPlan.legs[i].stops.length-1:Math.max(0,Math.min(s.last??0,journeyMapPlan.legs[i].stops.length-1));
  for(const leg of journeyLegLayers){
    const last=reached(leg.i),complete=last>=leg.stops.length-1,riding=active&&['riding','alight'].includes(s.phase),current=riding&&leg.i===s.legIndex;
    const guided=current?busGuidance:null;
    const key=[last,complete,active,current,guided?.along==null?'':Math.round(guided.along/4),guided?.remaining?.length].join('/');
    if(leg.paintKey===key)continue;leg.paintKey=key;
    let cut=0;
    if(last>0&&!complete){const p=leg.stops[last];let best=Infinity;for(let k=0;k<leg.points.length;k++){const q=leg.points[k],d=(q[0]-p.lat)**2+(q[1]-p.lon)**2;if(d<best){best=d;cut=k;}}}
    if(complete)cut=leg.points.length-1;
    const pts=last>0?leg.points.slice(0,cut+1):[];
    const passed=guided?.passed??pts,remaining=guided?.remaining??(last>0?leg.points.slice(cut):leg.points);
    leg.passed.setLatLngs(passed);leg.passed.setStyle?.({weight:current?8:active?5:6,opacity:active?(current ? .85 : .25):1});
    if(leg.base){leg.base.setLatLngs(active&&complete?[]:active&&current?remaining:leg.points);leg.base.setStyle({weight:current?9:active?4:6,opacity:active?(current?1:.23):1});}
    leg.outline?.setLatLngs(active&&complete?[]:active&&current?remaining:leg.points);
    leg.outline?.setStyle({weight:current?15:active?7:10,opacity:active?(current?.95:.25):.9});
  }
  for(const d of journeyDots){const last=reached(d.i),passed=d.index<=last,next=matches&&d.i===s.legIndex&&s.phase==='riding'&&d.index===last+1;
    d.passed=passed;d.next=next;styleJourneyStop(d);
    const visible=!active||next||d.i===s.legIndex&&['riding','alight'].includes(s.phase)&&!passed;
    if(d.visible!==visible){d.visible=visible;d.dot.setStyle?.({opacity:visible?1:.18,fillOpacity:visible?1:.16});}
  }
  for(const w of journeyWalkLayers){const opacity=active?(walkingSession?.key.startsWith(w.id+'|')?0:.19):1;if(w.opacity!==opacity){w.opacity=opacity;w.base.setStyle({opacity});}const outline=active?0:.9;if(w.outlineOpacity!==outline){w.outlineOpacity=outline;w.outline?.setStyle({opacity:outline});}}
}

window.BSO_TRIP_FLEET=s=>{
  if(!s?.active||!tripMapVisible()){tripFleetLayer?.clearLayers();tripFleetKey='';return;}
  if(!map)return;
  const now=Date.now(),eligible=(s.fleet||[]).filter(v=>(!s.vehicle||String(v.prefix)===String(s.vehicle))&&Number.isFinite(v.lat)&&Number.isFinite(v.lon)&&Math.abs(v.lat)<=90&&Math.abs(v.lon)<=180&&Number.isFinite(v.capturedAt)&&v.capturedAt<=now+15000&&now-v.capturedAt<=180000);
  const fleet=uniqueVehicles(eligible.map(v=>({...v,capturedAt:new Date(v.capturedAt).toISOString()})),now).map(v=>({...v,capturedAt:Date.parse(v.capturedAt)}));
  const key=JSON.stringify([s.vehicle,fleet]);if(key===tripFleetKey)return;tripFleetKey=key;
  if(!tripFleetLayer)tripFleetLayer=L.layerGroup().addTo(map);tripFleetLayer.clearLayers();
  for(const group of vehiclePositionGroups(fleet)){
    group.sort((a,b)=>vehicleIdentity(a).localeCompare(vehicleIdentity(b)));
    group.forEach((v,i)=>{
      const offset=vehicleDisplayOffset(i,group.length),confirmed=!!s.vehicle&&String(v.prefix)===String(s.vehicle),color=confirmed?'#087f83':'#64748b';
      const icon=L.divIcon({className:'journey-marker',html:'<span class="journey-map-pin" style="background:'+color+'">'+tripBusGlyph+'</span>',iconSize:[30,30],iconAnchor:[15-offset[0],15-offset[1]],tooltipAnchor:offset});
      L.marker([v.lat,v.lon],{icon,zIndexOffset:confirmed?450:100,opacity:now-v.capturedAt>90000?.6:1}).addTo(tripFleetLayer).bindTooltip(esc(confirmed?'Seu ônibus · '+v.prefix:'Ônibus da linha · '+v.prefix),{direction:'top',offset:[0,-13],permanent:group.length>1});
    });
  }
};
// Active street geometry is drawn independently of the bus lines. All layers
// use the real pedestrian route; raw GPS stays independent of route snapping.
let walkingLayer=null,walkingPaint=null,walkingSession=null,walkingRequest=0;
function hideWalkingNavigation(){
  const panel=$('walkingNav');if(panel)panel.hidden=true;
  if(walkingLayer)walkingLayer.clearLayers();walkingPaint=null;
  walkingSession=null;walkingRequest++;walkingGuidance=null;navigationMemo=null;
}
function updateWalkingNavigation(){
  const nav=window.BSO_LIVE_NAVIGATION,panel=$('walkingNav');
  const s0=tripMapState,visible=tripMapVisible(),stamp=passengerPosition?.timestamp;
  const memo=[journeyMapPlan,visible,s0?.phase,s0?.legIndex,s0?.last,s0?.remaining,s0?.gpsFresh,s0?.synced,s0?.manualBoarded,stamp,!!s0&&window.BSO_IS_ACTIVE_JOURNEY_MAP(s0.plan),walkingSession?.route,walkingSession?.pending];
  if(navigationMemo&&memo.every((v,i)=>v===navigationMemo[i]))return;
  navigationMemo=memo;
  const stage=nav&&visible&&tripMapState&&window.BSO_IS_ACTIVE_JOURNEY_MAP?.(tripMapState.plan)?nav.activeWalkingStage(journeyMapPlan,tripMapState):null;
  if(!stage||!map||!panel){
    if(walkingSession||walkingPaint)hideWalkingNavigation();
    const s=tripMapState,leg=journeyMapPlan?.legs?.[s?.legIndex];
    busGuidance=nav&&onNavigationMap()&&leg?nav.busNavigation(leg,s,passengerPosition):null;
    routeGuidanceBearing=busGuidance?.bearing??null;
    if(panel&&onNavigationMap()&&leg&&['riding','alight'].includes(s.phase)){
      const stops=leg.stops||[],next=stops[Math.max(0,Math.min(stops.length-1,(s.last??0)+1))];
      const alight=s.phase==='alight',final=alight||s.remaining===1;
      panel.hidden=false;panel.dataset.mode='bus';
      $('navManeuver').textContent=final?'↓':'↑';
      $('walkingNavTitle').textContent=alight?'Desembarque agora':final?'Desça na próxima parada':'Próxima parada';
      $('walkingNavTarget').hidden=false;$('walkingNavTarget').textContent=next?.name||leg.destination||'';
      const m=busGuidance?.nextMeters,dist=Number.isFinite(m)?(m>=1000?(m/1000).toFixed(1).replace('.',',')+' km':Math.round(m/5)*5+' m'):'';
      $('walkingNavDetail').textContent=[leg.line,dist,!passengerPosition?'Aguardando GPS':s.gpsFresh===false?'GPS sem atualização':leg.approximate?'Traçado aproximado':''].filter(Boolean).join(' · ');
    }else if(panel)panel.hidden=true;
    return;
  }
  const key=stage.id+'|'+stage.target.lat+'|'+stage.target.lon+'|'+journeyMapPlan.legs.map(l=>l.line).join('/');
  if(walkingSession?.key!==key){walkingRequest++;walkingSession={key,route:null,lastRequest:0,offCount:0,lastFix:null,pending:false};}
  const session=walkingSession,route=session.route||stage.route,progress=nav.walkingProgress(stage,passengerPosition,route);
  busGuidance=null;
  walkingGuidance=progress.arrived||progress.offRoute?null:nav.routeGuidance(route.points,passengerPosition,{approximate:route.approximate});
  routeGuidanceBearing=walkingGuidance?.bearing??null;
  panel.hidden=false;panel.dataset.mode='walk';const text=nav.walkingText(stage,progress,!!passengerPosition);
  const turn=walkingGuidance?.turn;$('navManeuver').textContent=progress.arrived?'✓':turn?.kind==='right'?'↱':turn?.kind==='left'?'↰':'↑';
  $('walkingNavTitle').textContent=turn&&!progress.approximate?(turn.kind==='right'?'Vire à direita':'Vire à esquerda')+' em '+turn.meters+' m':text.title;
  $('walkingNavDetail').textContent=session.pending?'Buscando caminho pelas ruas…':progress.approximate&&!progress.arrived?'Trajeto a pé não confirmado · '+text.detail:progress.offRoute?'Recalculando caminho em breve':text.detail;
  $('walkingNavTarget').textContent=stage.target.name||'';
  $('walkingNavTarget').hidden=progress.arrived;
  if(!walkingLayer)walkingLayer=L.layerGroup().addTo(map);
  if(!walkingPaint){
    const pane=map.getPane('bsoWalking')||map.createPane('bsoWalking',map.getPane('overlayPane')?.parentElement);pane.style.zIndex='406';
    const renderer=map.bsoWalkingRenderer||(map.bsoWalkingRenderer=L.svg({pane:'bsoWalking',padding:.15}));
    const paint=(color,weight,dashArray)=>L.polyline([],{pane:'bsoWalking',renderer,color,weight,dashArray,lineCap:'round',lineJoin:'round',interactive:false,opacity:1}).addTo(walkingLayer);
    walkingPaint={passed:paint('#a1aeb7',6,'2 9'),outline:paint('#fff',12,'2 9'),remaining:paint('#2679dc',7,'2 9'),key:''};
  }
  const paintKey=JSON.stringify([progress.passed,progress.remaining,progress.approximate]);
  if(walkingPaint.key!==paintKey){
    walkingPaint.key=paintKey;walkingPaint.passed.setLatLngs(progress.approximate?[]:progress.passed);
    walkingPaint.outline.setLatLngs(progress.approximate?[]:progress.remaining);walkingPaint.remaining.setLatLngs(progress.approximate?[]:progress.remaining);
    walkingPaint.remaining.setStyle({color:progress.approximate?'#647f9d':'#2679dc'});
  }
  const q=passengerPosition?.coords;
  if(stamp!=null&&stamp!==session.lastFix){session.lastFix=stamp;session.offCount=progress.offRoute&&progress.good?session.offCount+1:0;}
  if(progress.arrived||!q||q.accuracy>45||session.pending||!nav.reroute||Date.now()-session.lastRequest<30000||(!route.approximate&&session.offCount<2))return;
  if(!route.approximate&&!progress.offRoute)return;
  session.pending=true;session.lastRequest=Date.now();const request=++walkingRequest;
  nav.reroute({lat:q.latitude,lon:q.longitude},stage.target).then(next=>{
    if(request!==walkingRequest||walkingSession!==session)return;
    if(next&&!next.approximate){session.route=next;session.offCount=0;}
  }).catch(()=>{}).finally(()=>{if(request===walkingRequest&&walkingSession===session){session.pending=false;navigationMemo=null;updateWalkingNavigation();renderNavigationLegs();movePassengerCamera();}});
}
function passengerIcon(heading){
  const hasHeading=Number.isFinite(heading);
  return L.divIcon({className:'bso-passenger-marker',iconSize:[34,34],iconAnchor:[17,17],html:hasHeading?'<svg viewBox="0 0 30 30" aria-hidden="true"><path d="M15 2 25 25 15 20 5 25Z" fill="#2479d8" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>':'<span class="bso-passenger-dot"></span>'});
}
// Animate only the location marker between real fixes. Route progress, tile
// queries, text and stop styles run at fix/state cadence, never at frame rate.
function paintPassenger(sample){
  if(!sample||!passengerDot)return;
  const {point,heading}=sample,hasHeading=Number.isFinite(heading);
  const prev=passengerRendered,iconChanged=hasHeading!==passengerDot.bsoHasHeading;
  // In automatic heading-up mode the pointer is screen-up, like a navigation
  // GPS. In free rotation it keeps its geographic course relative to the map.
  const follows=followPassenger&&onNavigationMap()&&hasHeading;
  const rotateWithView=!follows,rotation=follows?0:heading??0;
  const orientationChanged=passengerDot.options.rotateWithView!==rotateWithView||passengerDot.options.rotation!==rotation;
  if(iconChanged){passengerDot.setIcon(passengerIcon(heading));passengerDot.bsoHasHeading=hasHeading;}
  passengerDot.options.rotateWithView=rotateWithView;passengerDot.options.rotation=rotation;
  if(!prev||prev.point[0]!==point[0]||prev.point[1]!==point[1])passengerDot.setLatLng(point);
  else if(iconChanged||orientationChanged||prev.heading!==heading)passengerDot.update();
  passengerRendered=sample;
}
function animatePassenger(){
  cancelFrame(passengerFrame);passengerFrame=null;
  const frame=time=>{
    passengerFrame=null;
    const sample=passengerMotion?.sample(time);if(!sample||!passengerDot)return;
    paintPassenger(sample);
    if(!sample.done)passengerFrame=requestFrame(frame);
  };
  if(typeof requestAnimationFrame==='function')frame(animNow());
  else frame(animNow()+10000);
}
window.BSO_TRIP_LOCATION=(position,focus=false)=>{
  // A temporary GPS loss does not change the user's choice to explore freely.
  if(!position){cancelFrame(passengerFrame);passengerFrame=null;cancelPassengerCamera();passengerLayer?.clearLayers();passengerDot=null;passengerAccuracy=null;passengerPoint=null;passengerPosition=null;passengerCourse=null;passengerVisualHeading=null;passengerCoursePosition=null;passengerRendered=null;accuracyRadius=null;accuracyPoint=null;passengerMotion?.reset();courseTracker?.reset();routeGuidanceBearing=null;cameraHeading=null;navigationMemo=null;updateWalkingNavigation();renderNavigationLegs();return;}
  const q=position.coords;if(!q||![q.latitude,q.longitude,q.accuracy].every(Number.isFinite))return;
  if(passengerPosition&&position.timestamp<=passengerPosition.timestamp){if(focus)movePassengerCamera(followPassenger);return;}
  start();if(!map)return;attachJourneyCamera();
  passengerPosition=position;
  const nav=window.BSO_LIVE_NAVIGATION;courseTracker??=nav?.createPassengerCourse?.();
  passengerCourse=courseTracker?courseTracker.update(position):nav?.passengerHeading(passengerCoursePosition,position)??null;
  passengerCoursePosition=position;
  // Derive both camera and arrow from this same fix and current route.
  updateWalkingNavigation();
  const raw=[q.latitude,q.longitude],guidance=onNavigationMap()?(busGuidance||walkingGuidance):null;
  const pose=nav?.navigationPose?.(position,passengerCourse,guidance)||{point:raw,heading:passengerCourse};
  passengerVisualHeading=pose.heading;
  passengerMotion??=nav?.createPassengerMotion?.();
  const now=animNow(),sample=passengerMotion?.update(position,pose.heading,now,pose.point);
  const pos=sample?.point||pose.point;
  passengerPoint=passengerMotion?.target()||pose.point;
  if(!passengerLayer)passengerLayer=L.layerGroup().addTo(map);
  if(!passengerDot){
    passengerAccuracy=L.circle(raw,{radius:q.accuracy,color:'#2479d8',fillOpacity:.10,weight:1,interactive:false}).addTo(passengerLayer);
    accuracyRadius=q.accuracy;accuracyPoint=raw;
    passengerDot=L.marker(pos,{icon:passengerIcon(pose.heading),zIndexOffset:600,rotateWithView:!(followPassenger&&onNavigationMap()),rotation:followPassenger&&onNavigationMap()?0:pose.heading??0,interactive:false,keyboard:false}).bindTooltip('Você está aqui').addTo(passengerLayer);
    passengerDot.bsoHasHeading=Number.isFinite(pose.heading);
  }else{
    if(!accuracyPoint||map.distance(accuracyPoint,raw)>1){passengerAccuracy.setLatLng(raw);accuracyPoint=raw;}
    if(Math.abs(q.accuracy-accuracyRadius)>=2){passengerAccuracy.setRadius(q.accuracy);accuracyRadius=q.accuracy;}
  }
  if(passengerMotion)animatePassenger();else paintPassenger({point:pos,heading:pose.heading});
  renderNavigationLegs();movePassengerCamera(focus&&followPassenger);
};
window.BSO_FOCUS_PASSENGER=()=>{
  // A deliberate GPS return cancels the last gesture's rotation inertia.
  // Otherwise it can race the programmatic pan and visually displace icons.
  map?.touchGestures?._stopRotateInertia?.();map?.stopHeadingUp?.();
  setFollowPassenger(true);cameraHasFix=false;cameraHeading=null;
  if(!$('explore').classList.contains('show-route'))window.BSO_PANE('arrivals');
  if(map&&passengerPoint){movePassengerCamera(true);$('mapa').scrollIntoView({block:'nearest'});}
};
$('explore').addEventListener('bso:pane',()=>{if(!tripMapVisible()){hideWalkingNavigation();cancelPassengerCamera();}else updateWalkingNavigation();syncNavigationMap();});
window.BSO_INSPECT_JOURNEY_POINT=async(p,stopId)=>{
  if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))return;
  window.BSO_PANE('arrivals');start();if(!map)return;
  resetView();map.invalidateSize({pan:false});
  const pos=[p.lat,p.lon];map.setView(pos,17,{animate:false});
  L.circleMarker(pos,{radius:9,color:'#fff',weight:3,fillColor:'#087f83',fillOpacity:1}).bindTooltip(esc(stopId?'Ponto de desembarque':p.name||'Destino')).addTo(locationLayer);
  const seq=++nearbySeq,el=$('nearbyStops');el.hidden=false;el.textContent='Buscando pontos próximos…';
  if(stopId)showStop(stopId);
  try{
    const nearby=await api('/stops/nearby',{lat:p.lat,lon:p.lon,radius:600,limit:12});
    if(seq!==nearbySeq||$('explore').dataset.pane!=='arrivals')return;
    const seed=stopId?(nearby.find(s=>String(s.id)===String(stopId))||(await api('/stops/'+encodeURIComponent(stopId)).catch(()=>null))?.stop||{...p,id:stopId}):null;
    if(seq!==nearbySeq)return;
    const list=visualStopGroups(seed?[seed,...nearby.filter(s=>String(s.id)!==String(stopId))]:nearby,(a,b)=>map.distance(a,b));
    const isDropoff=s=>stopId!=null&&stopMembers(s).some(m=>String(m.id)===String(stopId));
    el.replaceChildren();const h=document.createElement('h3');h.textContent=stopId?'Ponto de desembarque e arredores':'Pontos próximos ao destino';el.append(h);
    const note=document.createElement('p');note.className='nearby-address';note.textContent='Até 600 m em linha reta · '+(p.name||'Destino');el.append(note);
    if(!list.length){const empty=document.createElement('p');empty.textContent='Nenhum ponto encontrado neste raio. Explore o mapa.';el.append(empty);}
    for(const s of list){
      const b=document.createElement('button');b.type='button';b.className='nearby-link';b.innerHTML='<span class="nearby-icon">'+STOP_PIN_SVG+'</span><span class="nearby-name">'+esc(compactStopName(s))+'</span><span class="nearby-distance">'+(isDropoff(s)?'Desembarque':Math.round(map.distance(pos,[s.lat,s.lon]))+' m')+'</span><span aria-hidden="true">›</span>';
      if(isDropoff(s))b.classList.add('active');
      b.onclick=()=>{el.querySelectorAll('button').forEach(btn=>btn.classList.toggle('active',btn===b));map.setView([s.lat,s.lon],17);showStop(s);};el.append(b);
    }
  }catch{if(seq===nearbySeq)el.textContent='Não foi possível buscar os pontos próximos. Tente novamente pelo mapa.';}
};
window.BSO_FOCUS_STEP = id => {
  setFollowPassenger(false);
  if(!map||!$('explore').classList.contains('show-route'))return;
  const target=journeyFocus.get(id);if(!target)return;
  map.invalidateSize({pan:false});
  if(target.getBounds){const b=target.getBounds();if(b.isValid())map.fitBounds(b,{padding:[35,35],maxZoom:17,animate:false});}
  else if(target.getLatLng){map.setView(target.getLatLng(),17,{animate:false});target.openTooltip?.();}
  $('mapa').scrollIntoView({block:'nearest',behavior:'auto'});
};
let journeyStopPopup=null;
window.BSO_CLOSE_JOURNEY_STOP=()=>{
  const state=journeyStopPopup;if(!state)return;
  journeyStopPopup=null;clearTimeout(state.timer);map?.closePopup(state.popup);
};
window.BSO_OPEN_JOURNEY_STOP=stop=>{
  if(!map||!tripMapVisible()||stop?.id==null||!Number.isFinite(stop.lat)||!Number.isFinite(stop.lon)||Math.abs(stop.lat)>90||Math.abs(stop.lon)>180)return false;
  window.BSO_CLOSE_JOURNEY_STOP();setFollowPassenger(false);
  const point={...stop,id:String(stop.id),name:String(stop.name||'Ponto de ônibus')};
  const content=document.createElement('section');content.className='journey-stop-popup-content';
  const heading=document.createElement('strong');heading.className='journey-stop-name';heading.textContent=compactStopName(point);
  const favorite=document.createElement('button');favorite.type='button';favorite.className='icon-btn journey-stop-favorite';
  const syncFavorite=()=>{const saved=isFavorite(point);favorite.textContent=saved?'★':'☆';favorite.setAttribute('aria-label',saved?'Remover dos favoritos':'Favoritar ponto');favorite.setAttribute('aria-pressed',String(saved));};
  syncFavorite();favorite.onclick=()=>{toggleFavoriteStop(point);syncFavorite();};
  const rows=document.createElement('div');rows.className='journey-stop-arrivals';rows.textContent='Consultando chegadas…';rows.setAttribute('aria-live','polite');
  rows.setAttribute('aria-label','Próximas chegadas');
  content.append(heading,favorite,rows);
  const popup=L.popup({className:'journey-stop-popup',maxWidth:290,minWidth:200,maxHeight:210,autoPan:true,autoPanPadding:[14,18]}).setLatLng([point.lat,point.lon]).setContent(content);
  const state={popup,timer:null,busy:false,data:null,nextFetch:0};journeyStopPopup=state;
  popup.on('remove',()=>{clearTimeout(state.timer);if(journeyStopPopup===state)journeyStopPopup=null;});
  const active=()=>journeyStopPopup===state&&tripMapVisible();
  const render=()=>{if(!active()||!state.data)return;const html=nearbyArrivalHtml(state.data,Date.now())||'Sem previsão confirmada para este ponto.';if(rows.innerHTML!==html){rows.innerHTML=html;popup.update();}};
  const refresh=async(force=false)=>{
    if(!active()||state.busy)return;clearTimeout(state.timer);
    if(document.visibilityState==='hidden'){state.timer=setTimeout(refresh,5000);return;}
    if(force||Date.now()>=state.nextFetch){
      state.busy=true;
      try{
        if(!state.group){
          state.group=await resolveStopGroup(point);
          if(!active())return;
          Object.assign(point,state.group);heading.textContent=compactStopName(point);syncFavorite();
        }
        const data=stopMembers(point).length>1?await fetchStopArrivals(point):await api('/stops/'+encodeURIComponent(point.id)+'/arrivals',point.id.startsWith('artesp:')?{allLines:true}:{});if(!active())return;state.data=data;}
      catch{if(!active())return;state.data=null;rows.textContent='Chegadas indisponíveis.';}
      finally{state.busy=false;}
      state.nextFetch=Date.now()+(hasRegionalStop(point)?5000:30000);
    }
    if(active()){render();state.timer=setTimeout(refresh,5000);}
  };
  popup.openOn(map);refresh(true);return true;
};
window.BSO_SHOW_TRIP = (plan,update=false) => {
  if(update&&!$('explore').classList.contains('show-route'))return false;
  if(!update){window.BSO_CLOSE_JOURNEY_STOP?.();window.BSO_PANE('trip',true);start();if(!map)throw Error('Mapa indisponível');map.invalidateSize({pan:false});resetView();++stopSeq;++officialSeq;++vehicleSeq;stopLayer.clearLayers();officialLayer.clearLayers();clearVehicles();}
  else routeLayer.clearLayers();
  journeyFocus=new Map();journeyMapPlan=plan;journeyMatches=new WeakMap();navigationMemo=null;journeyLegLayers=[];journeyWalkLayers=[];journeyDots=[];
  const stopPane=map.getPane?.('bsoJourneyStops')||map.createPane?.('bsoJourneyStops',map.getPane?.('overlayPane')?.parentElement);if(stopPane)stopPane.style.zIndex='410';
  const stopRenderer=map.bsoJourneyStopRenderer||(map.bsoJourneyStopRenderer=L.svg?.({pane:'bsoJourneyStops',padding:.1}));
  const layers=[],intermediateStops=[];
  const line=(points,color,weight,dashArray,id)=>{
    if(!points?.length)return;
    const outline=L.polyline(points,{color:'#fff',weight:weight+4,opacity:.9,interactive:false,lineCap:'round',lineJoin:'round'}).addTo(routeLayer);
    const l=L.polyline(points,{color,weight,dashArray,opacity:1,lineCap:'round',lineJoin:'round'}).addTo(routeLayer);l.bsoOutline=outline;layers.push(l);journeyFocus.set(id,l);return l;
  };
  const glyphs={origin:'<circle cx="12" cy="10" r="4"/><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/>',dest:'<circle cx="12" cy="10" r="3"/><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/>',bus:'<rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14M8 18v3m8-3v3M8 15h1m6 0h1"/>',transfer:'<path d="M3 8h17l-4-4M21 16H4l4 4"/>'};
  const mark=(p,label,color,kind,id,permanent=false)=>{
    const html='<span class="journey-map-pin" style="background:'+color+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+glyphs[kind]+'</svg></span>';
    const m=L.marker([p.lat,p.lon],{icon:L.divIcon({className:'journey-marker',html,iconSize:[30,30],iconAnchor:[15,15]}),zIndexOffset:kind==='origin'||kind==='dest'?300:150,attribution:p.provider==='GOOGLE_PLACES_UI_KIT'?'Google Maps (local selecionado)':undefined}).addTo(routeLayer);
    m.bindTooltip(esc(label+(p.provider==='GOOGLE_PLACES_UI_KIT'?' · Google Maps':'')),{direction:'top',offset:[0,-13],permanent,className:'journey-map-label'});
    if(id==='dest')m.on('click',()=>{$('explore').dispatchEvent(new CustomEvent('bso:journey-point',{detail:id}));});
    else if(id.startsWith('board-')||id.startsWith('alight-'))m.on('click',()=>window.BSO_OPEN_JOURNEY_STOP?.(p));
    layers.push(m);journeyFocus.set(id,m);return m;
  };
  const walk=(id,a,b)=>{
    const r=plan.walkRoutes?.[id],pts=r?.points||[[a.lat,a.lon],[b.lat,b.lon]];
    if(a.lat===b.lat&&a.lon===b.lon)return;
    const l=line(pts,r&&!r.approximate?'#52616d':'#87939b',4,r&&!r.approximate?'5 7':'2 8',id);
    if(l){journeyWalkLayers.push({id,base:l,outline:l.bsoOutline});l.bindTooltip(r&&!r.approximate?'Caminhada pelas ruas · '+r.meters+' m':'Caminhada aproximada');}
  };
  const first=plan.legs[0],last=plan.legs.at(-1);
  walk('walk-start',plan.origin,first.from);
  plan.legs.forEach((leg,i)=>{
    const color=/^#[0-9a-f]{6}$/i.test(leg.color||'')?leg.color:['#087f83','#df711d','#7557b5'][i%3];
    const points=leg.points?.length>1?leg.points:leg.stops.map(s=>[s.lat,s.lon]);
    let base=null;if(points.length>1){base=line(points,color,6,leg.approximate?'8 6':null,'bus-'+i);base?.bindTooltip('Linha '+esc(leg.line)+(leg.approximate?' · traçado aproximado':''));}
    if(points.length>1){const passed=L.polyline([],{color:'#9ca8ae',weight:6,opacity:1,interactive:false,lineCap:'round',lineJoin:'round'}).addTo(routeLayer);journeyLegLayers.push({i,points,stops:leg.stops,passed,base,outline:base?.bsoOutline});}
    for(const [offset,stop] of (leg.stops||[]).slice(1,-1).entries()){
      if(!stop||!Number.isFinite(stop.lat)||!Number.isFinite(stop.lon)||Math.abs(stop.lat)>90||Math.abs(stop.lon)>180)continue;
      if([leg.from,leg.to].some(p=>p&&(String(p.id)===String(stop.id)&&p.id!=null||p.lat===stop.lat&&p.lon===stop.lon)))continue;
      intermediateStops.push({stop,color,lineCode:leg.line,i,index:offset+1});
    }
    mark(leg.from,'Embarque '+leg.line,color,'bus','board-'+i,i===0);
    mark(leg.to,i<plan.legs.length-1?'Baldeação':'Desembarque '+leg.line,i<plan.legs.length-1?'#a85413':color,i<plan.legs.length-1?'transfer':'bus','alight-'+i,true);
    if(i<plan.legs.length-1){const tr=plan.connections?.[i]||(i===0?plan.transfer:null);if(tr?.meters>0)walk('walk-'+(i+1),tr.from,tr.to);else if(tr)journeyFocus.set('walk-'+(i+1),journeyFocus.get('alight-'+i));}
  });
  walk('walk-end',last.to,plan.dest);
  const displayedStops=new Set();
  for(const {stop,color,lineCode,i,index} of intermediateStops){
    const key=JSON.stringify([stop.id??null,stop.lat,stop.lon]);
    if(displayedStops.has(key))continue;displayedStops.add(key);
    const raw=[stop.lat,stop.lon],shape=plan.legs[i].points;
    const point=window.BSO_LIVE_NAVIGATION?.snapStopToRoute?.(raw,shape)||raw;
    const dot=L.circleMarker(point,{pane:'bsoJourneyStops',renderer:stopRenderer,radius:4.5,color,weight:2.2,opacity:1,fillColor:'#fff',fillOpacity:1,className:'journey-intermediate-stop',bubblingMouseEvents:false}).addTo(routeLayer);
    const label=String(stop.name||'Ponto de ônibus');
    dot.bindTooltip(esc(label)+' · '+esc(lineCode),{direction:'top',offset:[0,-5],permanent:false,className:'journey-map-label'});
    dot.on('click',()=>{if(!window.BSO_OPEN_JOURNEY_STOP?.(stop))dot.openTooltip();});
    layers.push(dot);journeyDots.push({dot,color,i,index,point});
  }
  mark(plan.origin,'Origem','#168346','origin','origin',true);mark(plan.dest,'Destino','#c83232','dest','dest',true);
  if(!journeyFocus.has('walk-start'))journeyFocus.set('walk-start',journeyFocus.get('origin'));
  if(!journeyFocus.has('walk-end'))journeyFocus.set('walk-end',journeyFocus.get('dest'));
  const box=L.featureGroup(layers).getBounds();if(!box.isValid())throw Error('Trajeto sem coordenadas');
  if(!update){map.fitBounds(box,{paddingTopLeft:[45,45],paddingBottomRight:[45,65],animate:false,maxZoom:17});document.querySelector('#explore .workspace')?.scrollTo({top:0,behavior:'auto'});window.scrollTo({top:0,behavior:'auto'});}
  if(tripMapState)window.BSO_TRIP_PROGRESS?.(tripMapState);
  const missing=!plan.walkRoutes||Object.values(plan.walkRoutes).some(r=>r.approximate);
  notice(missing?'Caminhada aproximada':'');
  if(typeof updateWalkingNavigation==='function')updateWalkingNavigation();
  if(tripMapState&&typeof renderNavigationLegs==='function')renderNavigationLegs();
  return true;
};
'''
p.write_text(redesign_app(app),encoding='utf-8')
with (WWW/'style.css').open('a',encoding='utf-8') as css:
    css.write("""
.trip-dialog{width:min(94vw,540px);max-height:88dvh;overflow:auto;border:1px solid #dbe4ea;border-radius:16px;padding:18px;color:#163c6a}
.trip-head,.trip-input{display:flex;align-items:center;justify-content:space-between;gap:8px}
.trip-dialog form{display:grid;gap:9px;margin:12px 0}
.trip-dialog label{font-size:12px;font-weight:700}
.trip-dialog input{min-width:0;width:100%;padding:10px;border:1px solid #cbd6e3;border-radius:8px}
.trip-dialog .nearby-link{margin:3px 0}
.trip-option{border:1px solid #dbe4ea;border-radius:10px;padding:12px;margin-top:10px}
.trip-option p{font-size:12px;margin:4px 0}
.trip-leg{padding:8px 0;border-top:1px solid #edf1f6;font-size:13px}
.trip-leg small{display:block;color:#58677b;margin:4px 0}
""")
print('Frontend mobile preparado.')
