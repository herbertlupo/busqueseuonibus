'use strict';

const $ = id => document.getElementById(id);

let map, stopLayer, vehicleLayer, routeLayer, locationLayer, officialLayer;
let officialSeq = 0, selectedLine = null, selectedStop = null;
let stopSeq = 0, vehicleSeq = 0, searchSeq = 0, detailSeq = 0, routeSeq = 0;
let moveTimer, watching = false;
let healthSeq = 0, healthSnapshot = null, fleetFailed = false, fleetLine = null;
const trackedVehicles = new Map();
let arrivalSeq = 0, arrivalSnapshot = null, regionalArrivalPending = null;
let arrivalAlert=null, stopLineColors=new Map(), arrivalRoute=null;
let nearbySeq=0,nearbyCards=[],nearbyPosition=null,nearbyAddress=null,nearbyBusy=false;
let savedLines=[], recentQueries=[];
try { savedLines=JSON.parse(localStorage.getItem('bso.lines')||'[]'); if(!Array.isArray(savedLines)) savedLines=[]; savedLines=savedLines.filter(l=>l&&typeof l.id==='string'); recentQueries=JSON.parse(localStorage.getItem('bso.recent')||'[]'); if(!Array.isArray(recentQueries)) recentQueries=[]; recentQueries=recentQueries.filter(q=>typeof q==='string'); } catch {}
function storeLocal(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
function rememberQuery(q){recentQueries=[q,...recentQueries.filter(x=>x!==q)].slice(0,6);storeLocal('bso.recent',recentQueries);renderQuickLinks();}
function removeRecentQuery(q){
 recentQueries=recentQueries.filter(item=>item!==q);storeLocal('bso.recent',recentQueries);renderQuickLinks();
}
function clearRecentQueries(){
 recentQueries=[];storeLocal('bso.recent',recentQueries);renderQuickLinks();
}
function updateFavoriteControls(){
 const hasRecords=Boolean(savedLines.length||recentQueries.length||favoriteStops.length||(typeof window!=='undefined'&&window.BSO_ITINERARY_COUNT?.()));
 const empty=$('noFavorites'),button=$('clearFavoriteRecords');
 if(empty)empty.hidden=hasRecords;if(button)button.disabled=!hasRecords;
}
if(typeof window!=='undefined')window.BSO_REFRESH_FAVORITE_CONTROLS=updateFavoriteControls;
function clearFavoriteRecords(){
 if(typeof window!=='undefined')window.BSO_CLEAR_ITINERARIES?.();
 savedLines=[];recentQueries=[];favoriteStops=[];
 storeLocal('bso.lines',savedLines);storeLocal('bso.recent',recentQueries);storeLocal(FAVORITE_KEY,favoriteStops);
 renderQuickLinks();renderFavorites();
}
function renderQuickLinks(){
 updateFavoriteControls();
 for(const id of ['homeQuickLinks','mapQuickLinks']){
  const el=$(id);if(!el)continue;el.replaceChildren();el.hidden=!savedLines.length&&!recentQueries.length;
  for(const [title,items,action] of [['★ Minhas linhas',savedLines,l=>{start();if(map)chooseLine(l,true);}],['Buscas recentes',recentQueries,q=>search(q)]]){
   if(!items.length)continue;const recent=items===recentQueries,h=document.createElement('h3');h.textContent=title;
   if(recent){const bar=document.createElement('div');bar.className='recent-search-heading';const clear=document.createElement('button');clear.type='button';clear.className='text-btn recent-clear';clear.textContent='Limpar buscas';clear.onclick=clearRecentQueries;bar.append(h,clear);el.append(bar);}else el.append(h);
   for(const item of items){
    const btn=document.createElement('button');btn.type='button';btn.className='favorite-link';btn.textContent=typeof item==='string'?item:item.code+' · '+item.name;btn.onclick=()=>action(item);
    if(recent){const row=document.createElement('div');row.className='recent-search-row';const remove=document.createElement('button');remove.type='button';remove.className='icon-btn recent-remove';remove.textContent='×';remove.setAttribute('aria-label','Remover busca '+item);remove.onclick=()=>removeRecentQuery(item);row.append(btn,remove);el.append(row);}else el.append(btn);
   }
  }
 }
 const btn=$('favoriteLine');if(btn&&selectedLine){const saved=savedLines.some(l=>l.id===selectedLine.id);btn.textContent=saved?'★ Linha favoritada':'☆ Favoritar linha';btn.setAttribute('aria-pressed',String(saved));}
}
async function showNearby(pos){
 nearbyPosition=pos;nearbyAddress=typeof addressName==='undefined'?null:addressName;nearbyCards=[];
 const seq=++nearbySeq,el=$('nearbyStops');if(!el)return;el.hidden=false;el.textContent='Buscando pontos próximos…';
 try{const stops=await api('/stops/nearby',{lat:pos[0],lon:pos[1],...(window.BSO_MOBILE&&selectedLine?.source==='ARTESP'?{line:selectedLine.id,radius:1500}:{})});if(seq!==nearbySeq)return;el.replaceChildren();const h=document.createElement('h3');h.textContent='Pontos próximos';el.append(h);
 for(const s of stops.slice(0,2)){const btn=document.createElement('button');btn.type='button';btn.className='nearby-link';btn.textContent=s.name+' · '+Math.round(map.distance(pos,[s.lat,s.lon]))+' m em linha reta';btn.onclick=()=>{map.setView([s.lat,s.lon],17);showStop(s.id);};el.append(btn);const detail=document.createElement('div');detail.className='nearby-arrivals';detail.textContent='Consultando chegadas…';el.append(detail);nearbyCards.push({s,detail,data:null});}
 if(!nearbyCards.length){const p=document.createElement('p');p.className='muted';p.textContent='Nenhum ponto vinculado à linha nesta área.';el.append(p);}
 refreshNearbyArrivals();
 }catch{if(seq===nearbySeq)el.textContent='Não foi possível buscar pontos próximos.';}
}

function nearbyArrivalHtml(data,now=Date.now(),limit=3){
 if(!data)return 'Consultando chegadas…';
 const regional=data.source==='ARTESP',referenceAt=regional?null:referenceTimestamp(data.reference);
 const rows=(data.arrivals||[]).map(v=>{const scheduled=regional&&v.scheduled===true,info=scheduled?null:busSignalInfo(v.capturedAt,now,false,regional?'ARTESP':'SPTrans');if(regional&&v.held&&info&&info.age!==null&&now-Date.parse(v.capturedAt)<=120000)Object.assign(info,{state:'warn',label:'Última estimativa válida'});const target=regional?Date.parse(v.etaAt):arrivalTimestamp(data.reference,v.time,referenceAt);const mins=Number.isFinite(target)&&target>=now-(scheduled?0:15000)&&(scheduled||info.state!=='bad')?Math.max(0,Math.ceil((target-now)/60000)):null;return {v,info,mins,target,scheduled};}).filter(r=>r.mins!==null||(!regional&&r.info?.state==='bad')).sort((a,b)=>(a.mins===null)-(b.mins===null)||a.target-b.target).slice(0,limit);
 if(!rows.length&&data.status==='NO_VERIFIED_STOP')return '';
 if(!rows.length)return 'Sem previsão recente para este ponto.';
 return rows.map(({v,info,mins,scheduled,target})=>'<div class="nearby-eta"><strong>'+esc(v.code)+'</strong><span>'+esc(v.destination)+'</span><b class="'+(scheduled?'':'confidence-'+esc(info.state))+'" title="'+esc(scheduled?'Horário programado':info.label+' · '+ageLabel(info.age))+'">'+(scheduled?'':signalSvg(info.state)+' ')+(mins===null?'—':mins===0?'agora':regional&&mins>=60?time(target):mins+' min')+'</b>'+(scheduled?'<small>Programado</small>':regional?'':'<small>Previsão Olho Vivo</small>')+'</div>').join('');
}
async function refreshNearbyArrivals(){
 if(nearbyBusy||!nearbyCards.length||$('nearbyStops').hidden||document.visibilityState==='hidden'||($('explore').dataset.pane&&$('explore').dataset.pane!=='arrivals'))return;
 const seq=nearbySeq,cards=nearbyCards.slice(),lineId=selectedLine?.id;nearbyBusy=true;
 try{await Promise.all(cards.map(async card=>{let data;try{data=await api('/stops/'+encodeURIComponent(card.s.id)+'/arrivals',lineId?{lineId}:{});}catch{data={status:'UNAVAILABLE',arrivals:[]};}if(seq===nearbySeq){card.data=data;card.detail.innerHTML=nearbyArrivalHtml(data);}}));}
 finally{nearbyBusy=false;if(seq!==nearbySeq)refreshNearbyArrivals();}
}
const FAVORITE_KEY = 'busqueseuonibus.favoriteStops.v1';
let favoriteStops = [];
try { const saved = JSON.parse(localStorage.getItem(FAVORITE_KEY) || '[]'); if (Array.isArray(saved)) favoriteStops = saved.filter(s => s && typeof s.id === 'string' && typeof s.name === 'string' && Number.isFinite(s.lat) && Number.isFinite(s.lon)).slice(0,30); } catch {}

// Repair only valid UTF-8 byte sequences misread as Latin-1/Windows-1252.
function repairTransitText(value) {
  let text = String(value ?? '');
  const extra = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
  const byte = c => {const n=c.charCodeAt(0);return n<=255?n:(extra.includes(c)?128+extra.indexOf(c):-1);};
  for(let pass=0;pass<3;pass++){
    const fixed=text.replace(/[\u00c2-\u00f4][\u0080-\u00bf\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013-\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]{1,3}/g, match=>{
      let out='';
      for(let i=0;i<match.length;){
        const first=byte(match[i]), count=first<224?2:first<240?3:4;
        const bytes=Array.from(match.slice(i,i+count),byte);
        if(first>=194&&first<=244&&bytes.length===count&&bytes.slice(1).every(b=>b>=128&&b<=191)){
          let cp=first & (count===2?31:count===3?15:7);
          for(const b of bytes.slice(1))cp=(cp<<6)|(b&63);
          if(cp>=(count===2?128:count===3?2048:65536)&&cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)){
            out+=String.fromCodePoint(cp);i+=count;continue;
          }
        }
        out+=match[i++];
      }
      return out;
    });
    if(fixed===text)break;
    text=fixed;
  }
  return text.normalize('NFC');
}
function repairTransitPayload(value) {
  if(Array.isArray(value)){value.forEach(repairTransitPayload);return value;}
  if(value&&typeof value==='object')for(const key of Object.keys(value)){
    if(typeof value[key]==='string'&&['name','description','destination','agency','headsign'].includes(key))value[key]=repairTransitText(value[key]);
    else if(value[key]&&typeof value[key]==='object')repairTransitPayload(value[key]);
  }
  return value;
}

const esc = s => repairTransitText(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const statusText = {
  ONLINE: 'Olho Vivo conectado',
  TOKEN_MISSING: 'Chave não configurada',
  AUTH_FAILED: 'Chave recusada pela SPTrans',
  UNAVAILABLE: 'Olho Vivo indisponível',
  NO_VERIFIED_STOP: 'Ponto sem correspondência oficial',
  NO_PREDICTION: 'Sem previsão neste momento'
};

const api = async (path, params = {}) => {
  const qs = Object.keys(params).length ? '?' + new URLSearchParams(params) : '';
  const r = await fetch('/api/v1' + path + qs);
  if (!r.ok) throw Error('HTTP ' + r.status);
  return repairTransitPayload(await r.json());
};

function renderHealth() {
  const el = $('health'), pill = el?.closest('.status');
  if (!pill || !healthSnapshot) return;
  const {status, timestamp, checkedAt} = healthSnapshot;
  const now = Date.now();
  const info = freshness(timestamp, now, [90, 180]);
  const check = freshness(checkedAt, now, [60, 180]);
  let state, label;
  if (status !== 'ONLINE') {
    state = status === 'TOKEN_MISSING' ? 'warn' : 'bad';
    label = statusText[status] || status;
  } else if (check.state === 'bad') {
    state = 'bad'; label = 'Sem comunicação recente';
  } else {
    state = info.state === 'bad' ? 'bad' : (info.state === 'warn' || check.state === 'warn') ? 'warn' : 'ok';
    label = state === 'ok' ? 'SPTrans ao vivo' : state === 'bad' ? 'SPTrans desatualizada' : 'SPTrans · atenção';
  }
  const age = info.age === null ? '' : ' · ' + ageLabel(info.age);
  const summary = label + age;
  if (el.textContent !== summary) el.textContent = summary;
  pill.dataset.state = state;
  pill.title = summary + (info.age === null ? ' · Sem horário confirmado da fonte' : ' · Idade dos dados da SPTrans');
}
async function pollHealth() {
  const seq = ++healthSeq;
  try {
    const data = await api('/status');
    if (seq !== healthSeq) return;
    const now = Date.now();
    const timestamps = [referenceTimestamp(data.reference, now), gpsTimestamp(data.latestCapturedAt, now)].filter(Number.isFinite);
    healthSnapshot = {status:data.olhoVivo, timestamp:timestamps.length ? Math.min(...timestamps) : null, checkedAt:now};
  } catch (e) {
    if (seq !== healthSeq) return;
    healthSnapshot = {status:'UNAVAILABLE',timestamp:healthSnapshot?.timestamp ?? null,checkedAt:Date.now()};
  }
  renderHealth();
}

function notice(message, tone = 'info') {
  const el = $('mapNotice');
  if (!el) return;
  el.textContent = message;
  el.dataset.tone = tone;
}

function emptyDetail() { return ''; }

const clearEmptyDetail = () => {
  if ($('detail')?.querySelector('.empty')) $('detail').innerHTML = '';
};

const STOP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9V4h18v5M4 4l-1 5v11M21 9v11M3 20h18M7 17v-4h10v4M7 17h10M8 17v3M16 17v3"/><circle cx="12" cy="9" r="1.5" fill="currentColor" stroke="none"/></svg>';
const BUS_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 2h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-1v2a1 1 0 0 1-2 0v-2H9v2a1 1 0 0 1-2 0v-2H6a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Zm0 3v5h12V5H6Zm1.5 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"/></svg>';

// Visual grouping only: each stop keeps its original provider, ID and coordinates.
function stopProvider(stop) {
  const source=String(stop.source||String(stop.id).split(':')[0]).toLowerCase();
  if(source==='artesp'||source==='emtu')return 'EMTU';
  if(source==='sptrans'||(!stop.source&&!String(stop.id).includes(':')))return 'SPTrans';
  return stop.source||source;
}
function groupMapStops(stops, distance, maxMeters=8) {
  const valid=stops.filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon));
  const regional=valid.filter(s=>stopProvider(s)==='EMTU').sort((a,b)=>a.lat-b.lat);
  const pairs=[];
  const delta=maxMeters/110000;
  for(const city of valid.filter(s=>stopProvider(s)==='SPTrans')){
    let lo=0,hi=regional.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(regional[mid].lat<city.lat-delta)lo=mid+1;else hi=mid;}
    for(let i=lo;i<regional.length&&regional[i].lat<=city.lat+delta;i++){
      const other=regional[i],meters=distance([city.lat,city.lon],[other.lat,other.lon]);
      if(meters<=maxMeters)pairs.push({city,other,meters});
    }
  }
  pairs.sort((a,b)=>a.meters-b.meters||String(a.city.id).localeCompare(String(b.city.id))||String(a.other.id).localeCompare(String(b.other.id)));
  const used=new Set(),groups=[];
  for(const {city,other} of pairs){
    if(used.has(city.id)||used.has(other.id))continue;
    used.add(city.id);used.add(other.id);groups.push([city,other]);
  }
  for(const s of valid)if(!used.has(s.id))groups.push([s]);
  return groups;
}
function sharedStopPopup(stops) {
  const panel=document.createElement('div');
  panel.className='shared-stop-popup';
  const title=document.createElement('strong');
  title.textContent='2 paradas neste local';panel.append(title);
  for(const stop of stops){
    const button=document.createElement('button');
    button.type='button';button.className='shared-stop-choice';
    const provider=document.createElement('b');provider.textContent=stopProvider(stop);
    const name=document.createElement('span');name.textContent=repairTransitText(stop.name);
    button.append(provider,name);
    button.onclick=()=>{map.closePopup();showStop(stop.id);};
    panel.append(button);
  }
  return panel;
}

const stopIcon = (selected, shared=false) => {
  const size = selected ? 28 : shared ? 26 : 22;
  return L.divIcon({
    className: 'stop-marker' + (selected ? ' is-selected' : '') + (shared ? ' is-shared' : ''),
    html: BUS_SVG + (shared ? '<span class="shared-stop-badge" aria-hidden="true">2</span>' : ''),
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
};
const officialIcon = () => L.divIcon({
  className: 'official-marker',
  html: BUS_SVG,
  iconSize: [22, 22],
  iconAnchor: [11, 11]
});

function start() {
  if (map) return;
  $('home').hidden = true;
  $('explore').hidden = false;
  if (location.hash !== '#mapa') history.replaceState(null, '', '#mapa');

  if (!window.L) {
    notice('Não foi possível carregar o mapa. Verifique a internet e recarregue.', 'warn');
    return;
  }

  map = L.map('map', { preferCanvas: true, zoomControl: false }).setView([-23.5505, -46.6333], 15);
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);

  routeLayer = L.layerGroup().addTo(map);
  stopLayer = L.layerGroup().addTo(map);
  officialLayer = L.layerGroup().addTo(map);
  vehicleLayer = L.layerGroup().addTo(map);
  locationLayer = L.layerGroup().addTo(map);

  map.on('moveend', () => { clearTimeout(moveTimer); moveTimer = setTimeout(refresh, 180); });
  if (innerWidth <= 640) document.querySelector('.legend')?.removeAttribute('open');

  refresh();

  if (!watching) {
    watching = true;
    setInterval(() => {
      if(document.visibilityState==='hidden')return;
      if(selectedLine?.source!=='ARTESP')loadVehicles();
      if(selectedStop&&!String(selectedStop.id).startsWith('artesp:'))loadArrivals(selectedStop,detailSeq);
      if(selectedLine?.source!=='ARTESP')refreshNearbyArrivals();
    },30000);
    const refreshRegional=()=>{if(document.visibilityState==='hidden')return;if(selectedLine?.source==='ARTESP'){loadVehicles();refreshNearbyArrivals();}if(String(selectedStop?.id).startsWith('artesp:'))loadArrivals(selectedStop,detailSeq);};
    setInterval(refreshRegional,5000);
    document.addEventListener('visibilitychange',refreshRegional);
  }
}

function locate() {
  start();
  if (!map) return;
  if (!navigator.geolocation) { notice('Geolocalização indisponível neste navegador.', 'warn'); return; }
  notice('Obtendo sua localização…');
  navigator.geolocation.getCurrentPosition(p => {
    const pos = [p.coords.latitude, p.coords.longitude];
    locationLayer.clearLayers();
    L.circle(pos, { radius: p.coords.accuracy, color: '#0891b2', fillOpacity: .08 }).addTo(locationLayer);
    L.circleMarker(pos, { radius: 8, color: '#fff', weight: 3, fillColor: '#0891b2', fillOpacity: 1 })
      .bindTooltip('Você está aqui').addTo(locationLayer);
    map.setView(pos, 16);
    showNearby(pos);
    notice('Localização encontrada.');
  }, () => {
    notice('Localização não autorizada. Navegue pelo mapa manualmente.', 'warn');
  }, { enableHighAccuracy: true, timeout: 10000 });
}

const bounds = () => {
  const b = map.getBounds();
  return { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() };
};

function refresh() {
  loadStops();
  loadVehicles();
  loadOfficial();
}

async function loadStops() {
  if (!map) return;
  const seq = ++stopSeq;
  stopLayer.clearLayers();
  if (map.getZoom() < 14) { notice('Aproxime o mapa para ver os pontos.', 'warn'); return; }
  try {
    const filter = $('only').checked && selectedLine ? { line: selectedLine.id } : {};
    const stops = await api('/stops', { ...bounds(), ...filter });
    if (seq !== stopSeq) return;
    const selected = selectedStop?.id;
    notice(stops.length + ' pontos nesta área' + (stops.length === 3000 ? ' · aproxime para ver todos' : ''));
    for (const group of groupMapStops(stops, (a,b)=>map.distance(a,b))) {
      const shared=group.length>1;
      const center=group.reduce((p,s)=>[p[0]+s.lat/group.length,p[1]+s.lon/group.length],[0,0]);
      const marker=L.marker(center,{icon:stopIcon(group.some(s=>s.id===selected),shared),title:shared?'SPTrans + EMTU':repairTransitText(group[0].name),zIndexOffset:shared?100:0}).addTo(stopLayer);
      if(shared){
        marker.bindTooltip('SPTrans + EMTU · 2 paradas');
        marker.bindPopup(()=>sharedStopPopup(group),{maxWidth:280,autoPan:true});
      }else{
        marker.bindTooltip(esc(group[0].name));
        marker.on('click',()=>showStop(group[0].id));
      }
    }
  } catch (e) {
    if (seq === stopSeq) notice('Não foi possível carregar os pontos. Aproxime ou tente novamente.', 'warn');
  }
}

function lineColor(line) { return /^#[0-9a-f]{6}$/i.test(line?.color || '') ? line.color : '#193b64'; }
function colorChip(line) { return '<i class="line-color" style="--line-color:'+lineColor(line)+'" aria-hidden="true"></i>'; }
function vehicleIcon() {
  return L.divIcon({
    className: 'vehicle-marker',
    html: '<span class="vehicle-glyph" style="--line-color:'+lineColor(arrivalRoute?.line||selectedLine)+'">'+BUS_SVG+'</span>',
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });
}
function vehicleInfo(v) {
  const info = busSignalInfo(v.capturedAt,Date.now(),false,v.source);
  if (v.lastKnown || (fleetFailed && info.state === 'ok')) return {...info,state:info.state==='ok'?'warn':info.state,label:'Última posição conhecida'};
  return info;
}
function vehiclePopup(v, info) {
  return `<div class="popup"><b>${esc(v.line)}</b><span>${esc(v.destination)}</span><small>Prefixo ${esc(v.prefix)} · GPS ${esc(time(v.capturedAt))}</small>${v.source==='ARTESP'?'<small>Fonte: <a href="https://ccm.artesp.sp.gov.br/" target="_blank" rel="noopener noreferrer">ARTESP — Centro de Controle Multimodal</a></small>':''}<span class="gps-label">${v.source==='ARTESP'?'GPS do veículo: ':''}${esc(info.label)} · ${esc(ageLabel(info.age))}</span></div>`;
}
function updateVehicleAppearance(entry) {
  const info = vehicleInfo(entry.vehicle);
  if(entry.vehicle.source==='ARTESP')entry.marker.setOpacity(entry.vehicle.lastKnown||fleetFailed?0.55:1);
  if (entry.marker.isPopupOpen()) entry.marker.setPopupContent(vehiclePopup(entry.vehicle, info));
}
function clearVehicles() {
  vehicleLayer?.clearLayers();
  trackedVehicles.clear();
}
async function loadVehicles() {
  if (!map) return;
  const seq = ++vehicleSeq;
  if(selectedLine?.source==='ARTESP'&&document.visibilityState==='hidden')return;
  const target=arrivalRoute?.vehicle;
  const line=target?.code||selectedLine?.code;
  const fleetKey=target?arrivalKey(target):(selectedLine?.id||'')+':'+line;
  if (!$('fleet').checked || !line) {
    clearVehicles(); fleetLine = null; fleetFailed = false; const fleetStatus=$('regionalFleetStatus');if(fleetStatus)fleetStatus.textContent='Ônibus no mapa desativados.';return;
  }
  if (fleetLine !== fleetKey) {
    clearVehicles(); fleetLine = fleetKey; fleetFailed = false;
  }
  try {
    const data=await (target?api('/vehicles',{line,prefix:String(target.prefix)}):api('/vehicles', { ...bounds(), line }));
    if (seq !== vehicleSeq) return;
    const fleetStatus=$('regionalFleetStatus');
    if(fleetStatus && selectedLine?.source==='ARTESP' && !target){
      const count=data.vehicles?.length||0;
      fleetStatus.textContent=data.status==='SCHEDULE_ONLY'?'ARTESP: GPS ainda não configurado.'
        :data.status==='DEGRADED'?(count?'ARTESP: '+count+' ônibus com última posição conhecida (GPS sem atualização).':'ARTESP: GPS sem atualização; nenhuma posição válida nesta área.')
        :data.status!=='ONLINE'?'ARTESP: serviço GPS indisponível ('+({NETWORK:'falha de conexão',INVALID_FORMAT:'resposta inválida',CLOCK_SKEW:'horário do dispositivo ou servidor divergente',LINE_NOT_FOUND:'linha ausente na resposta',LINE_UNAVAILABLE:'linha indisponível no CCM',INVALID_ENDPOINT:'endereço inválido',INTERNAL:'erro interno'}[data.reason]||(/^HTTP_\d{3}$/.test(data.reason||'')?data.reason.replace('_',' '):'sem diagnóstico'))+').'
        :count?'':'ARTESP: nenhuma posição recente nesta área. Veja o itinerário completo.';
      if(['HTTP_401','HTTP_403'].includes(data.reason)){
        fleetStatus.textContent='ARTESP: acesso ao GPS recusado ('+data.reason.replace('_',' ')+'). Consulte a linha '+selectedLine.code+' no mapa oficial. ';
        const officialLink=document.createElement('a');
        officialLink.href='https://ccm.artesp.sp.gov.br/onibus/ao-vivo/';
        officialLink.target='_blank';officialLink.rel='noopener noreferrer';
        officialLink.textContent='Abrir ônibus ao vivo — ARTESP';
        fleetStatus.append(officialLink);
      }
    }
    if (!['ONLINE','DEGRADED'].includes(data.status)) {
      fleetFailed = true;
      trackedVehicles.forEach((entry,key)=>{if(entry.vehicle.source==='ARTESP'&&Date.now()-Date.parse(entry.vehicle.capturedAt)>900000){vehicleLayer.removeLayer(entry.marker);trackedVehicles.delete(key);}else updateVehicleAppearance(entry);});
      return;
    }
    fleetFailed = data.status==='DEGRADED';
    const seen = new Set();
    for (const v of data.vehicles || []) {
      if(target&&!matchesArrivalVehicle(target,v))continue;
      if(!Number.isFinite(v.lat)||!Number.isFinite(v.lon))continue;
      const key = String(v.prefix) + ':' + String(v.direction);
      seen.add(key);
      let entry = trackedVehicles.get(key);
      if (!entry) {
        const info = vehicleInfo(v);
        const marker = L.marker([v.lat, v.lon], {icon:vehicleIcon(),zIndexOffset:500})
          .bindPopup(() => {const current=trackedVehicles.get(key)?.vehicle||v;return vehiclePopup(current,vehicleInfo(current));}).addTo(vehicleLayer);
        entry = {marker,vehicle:v};
        trackedVehicles.set(key,entry);
        updateVehicleAppearance(entry);
      } else {
        entry.vehicle = v;
        entry.marker.setLatLng([v.lat,v.lon]);
        updateVehicleAppearance(entry);
      }
    }
    for (const [key,entry] of trackedVehicles) {
      if (!seen.has(key)) { vehicleLayer.removeLayer(entry.marker); trackedVehicles.delete(key); }
    }
  } catch (e) {
    if (seq === vehicleSeq) {
      const fleetStatus=$('regionalFleetStatus');if(fleetStatus)fleetStatus.textContent='ARTESP: não foi possível consultar o GPS.';
      fleetFailed = true;
      trackedVehicles.forEach(updateVehicleAppearance);
    }
  }
}

function addResult(code, name, onClick, line) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'result';
  b.innerHTML = `<span class="result-code">${colorChip(line)}${esc(code)}</span><span class="result-name">${esc(name)}</span><span class="result-go" aria-hidden="true">→</span>`;
  b.onclick = onClick;
  $('results').append(b);
}

async function search(query) {
  clearArrivalRoute();
  start();
  if (!map) return;
  const seq = ++searchSeq;
  $('mapQuery').value = query;
  rememberQuery(query);
  clearEmptyDetail();
  $('results').innerHTML = '<p class="loading">Buscando linhas…</p>';
  try {
    const lines = await api('/lines', { query });
    if (seq !== searchSeq) return;

    if (!lines.length && /^\d{4,6}$/.test(query)) {
      $('results').innerHTML = `<div class="panel-head"><span class="panel-title">Nenhuma linha</span></div>
        <p class="muted">Nada encontrado para “${esc(query)}”. Verificando se é um prefixo de veículo…</p>`;
      const f = await api('/vehicles', { prefix: query });
      if (seq !== searchSeq) return;
      for (const v of f.vehicles) {
        addResult(`Veículo ${v.prefix}`, v.line + ' · ' + (v.destination || 'em operação'), () => {
          map.setView([v.lat, v.lon], 16);
          chooseLine({ id: v.line, code: v.line, name: v.destination }, false);
        });
      }
      if (f.status !== 'ONLINE') $('results').append(Object.assign(document.createElement('p'), { className: 'muted', textContent: statusText[f.status] || f.status }));
      return;
    }

    $('results').innerHTML = `<div class="panel-head"><span class="panel-title">Resultados</span><span class="count">${lines.length} ${lines.length === 1 ? 'linha' : 'linhas'}</span></div>`;
    if (!lines.length) {
      $('results').insertAdjacentHTML('beforeend', `<p class="muted">Nenhuma linha encontrada para “${esc(query)}”. Tente o número completo (ex.: 1016-10) ou o nome do destino.</p>`);
      return;
    }
    for (const l of lines) addResult(l.code, l.name, () => chooseLine(l), l);
    if (lines.length === 1 && (/^\d{4}-\d{2}$/.test(query.trim()) || (lines[0].source==='ARTESP'&&String(lines[0].code).toUpperCase()===query.trim().toUpperCase()))) chooseLine(lines[0], true);
  } catch (e) {
    if (seq === searchSeq) $('results').innerHTML = '<p class="muted">Não foi possível buscar agora. Tente novamente.</p>';
  }
}

async function chooseLine(line, fit = false, focusStop = null) {
  clearArrivalRoute();
  const seq = ++routeSeq;
  selectedLine = line;
  const focus=focusStop&&Number.isFinite(focusStop.lat)&&Number.isFinite(focusStop.lon);
  if(focus)fit=false;else if(line.source==='ARTESP')fit=true;
  if(nearbyPosition&&!$('nearbyStops').hidden)showNearby(nearbyPosition,nearbyAddress);
  clearEmptyDetail();
  $('results').innerHTML = `
    <div class="panel-head"><span class="panel-title">Linha selecionada</span><button id="clearLine" type="button" class="icon-btn" title="Remover seleção" aria-label="Remover seleção">×</button></div>
    <div class="selected-line"><span class="line-code">${colorChip(line)}${esc(line.code)}</span><div><h2>${esc(line.destination||line.name)}</h2><p>${esc(line.source==='ARTESP' ? 'EMTU / ARTESP · Ônibus metropolitano' : line.id !== line.code ? 'Código interno ' + line.id : 'Posições ao vivo no mapa')}</p></div></div>
    ${line.source==='ARTESP'?'<p id="regionalFleetStatus" class="muted" role="status">ARTESP: consultando disponibilidade do GPS…</p>':''}
    <button id="fitRoute" type="button" class="btn ghost full">Ver itinerário no mapa</button>
    <button id="favoriteLine" type="button" class="btn ghost full" aria-pressed="false">☆ Favoritar linha</button>
`;
  $('clearLine').onclick = resetView;
  $('favoriteLine').onclick=()=>{const current=selectedLine;if(!current)return;if(savedLines.some(l=>l.id===current.id))savedLines=savedLines.filter(l=>l.id!==current.id);else {if(savedLines.length>=30){notice('Limite de 30 linhas favoritas.','warn');return;}savedLines.push(current);}storeLocal('bso.lines',savedLines);renderQuickLinks();};
  renderQuickLinks();
  routeLayer.clearLayers();
  if(focus){
    $('fleet').checked=true;
    map.invalidateSize({pan:false});
    map.setView([focusStop.lat,focusStop.lon],17,{animate:false});
    $('mapa')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  refresh();
  try {
    const paths = await api('/lines/' + encodeURIComponent(line.id) + '/route');
    if (seq !== routeSeq) return;
    for (const p of paths) {
      if (p.points.length) {
        L.polyline(p.points, {
          color: lineColor(line),
          dashArray: p.direction === '0' ? null : '9 7',
          weight: 5, opacity: .85, interactive: false
        }).addTo(routeLayer);
      }
    }
    const box = L.featureGroup(routeLayer.getLayers()).getBounds();
    $('fitRoute').onclick = () => { if (box.isValid()) map.fitBounds(box, { padding: [24, 24] }); };
    if (fit && box.isValid()) map.fitBounds(box, { padding: [24, 24] });
  } catch (e) {
    if (seq === routeSeq) $('results').insertAdjacentHTML('beforeend', '<p class="muted">Itinerário indisponível para esta linha.</p>');
  }
}

const time = v => {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d)) return '—';
  return d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
};

function favoriteKey(stop) { return (stop.official ? 'official:' : 'gtfs:') + stop.id; }
function isFavorite(stop) { return favoriteStops.some(s => favoriteKey(s) === favoriteKey(stop)); }
function renderFavorites() {
  updateFavoriteControls();
  for (const id of ['homeFavorites','mapFavorites']) {
    const area = $(id);
    if (!area) continue;
    area.replaceChildren();
    area.hidden = favoriteStops.length === 0;
    if (area.hidden) continue;
    const heading = document.createElement('h3');
    heading.textContent = '★ Meus pontos';
    area.append(heading);
    for (const stop of favoriteStops) {
      const button = document.createElement('button');
      button.type='button'; button.className='favorite-link'; button.textContent=stop.name || stop.id;
      button.title='Abrir ponto '+stop.id;
      button.onclick=()=>{
        start(); if (!map) return;
        map.setView([stop.lat,stop.lon],16);
        if (stop.official) { $('official').checked=true; loadOfficial(); showOfficial(stop); }
        else showStop(stop.id);
      };
      area.append(button);
    }
  }
  const button=$('favoriteStop');
  if (button && selectedStop) {
    const saved=isFavorite(selectedStop);
    button.textContent=saved?'★ Favoritado':'☆ Favoritar ponto';
    button.setAttribute('aria-pressed',String(saved));
  }
}
function toggleFavoriteStop(stop) {
  if(!stop||stop.id==null||!Number.isFinite(stop.lat)||!Number.isFinite(stop.lon))return false;
  const saved=isFavorite(stop);
  if(!saved&&favoriteStops.length>=30){notice('Limite de 30 pontos favoritos. Remova um antes de adicionar.','warn');return false;}
  const next=saved?favoriteStops.filter(s=>favoriteKey(s)!==favoriteKey(stop)):[...favoriteStops,{...stop,id:String(stop.id),name:String(stop.name||stop.id)}];
  try{localStorage.setItem(FAVORITE_KEY,JSON.stringify(next));}catch{notice('Não foi possível salvar os favoritos neste navegador.','warn');return false;}
  favoriteStops=next;renderFavorites();return true;
}
function bindStopActions() {
  arrivalAlert=null;
  $('arrivals').onclick=e=>{
    const btn=e.target.closest('button[data-alert-key]');if(!arrivalSnapshot||!selectedStop)return;
    if(!btn){if(e.target.closest('[data-clear-arrival-route]')){clearArrivalRoute();renderArrivals();refresh();return;}const row=e.target.closest('[data-arrival-key]');const v=row&&arrivalSnapshot.data.arrivals?.find(v=>arrivalKey(v)===row.dataset.arrivalKey);if(v)showArrivalRoute(v);return;}
    const key=btn.dataset.alertKey;
    if(arrivalAlert?.key===key)arrivalAlert=null;
    else arrivalAlert={key,fired:false,message:''};
    renderArrivals();
  };
  $('favoriteStop').onclick=()=>{if(selectedStop)toggleFavoriteStop(selectedStop);};
  $('refreshArrivals').onclick=()=>{ if(selectedStop) loadArrivals(selectedStop,detailSeq); };
  renderFavorites();
}
const stopActions = () => '<div class="quick stop-actions"><button id="favoriteStop" type="button" class="btn ghost small" aria-pressed="false">☆ Favoritar ponto</button><button id="refreshArrivals" type="button" class="btn ghost small">↻ Atualizar previsões</button></div>';

async function showStop(id) {
  clearArrivalRoute();
  const seq = ++detailSeq;
  selectedStop = null;
  $('detail').innerHTML = '<p class="loading">Carregando ponto…</p>';
  try {
    const d = await api('/stops/' + encodeURIComponent(id));
    if (seq !== detailSeq) return;
    selectedStop = d.stop;
    arrivalSnapshot = null;
    stopLineColors=new Map(d.lines.map(l=>[l.code,l]));

    $('detail').innerHTML = `
      <div class="panel-head"><span class="panel-title">Ponto ${esc(d.stop.id)}</span><button id="closeStop" type="button" class="icon-btn" aria-label="Fechar ponto">×</button></div>
      <h2 class="stop-name">${esc(d.stop.name)}</h2>
      <p class="muted">${esc(d.stop.description)}</p>
      ${stopActions()}
      <div id="arrivals" class="card arrivals"><p class="loading">Consultando previsão oficial…</p></div>
      <div class="section-head"><h3>Linhas neste ponto</h3><span class="count">${d.lines.length} ${d.lines.length === 1 ? 'sentido' : 'sentidos'}</span></div>
      <div id="stopLines"></div>`;

    $('closeStop').onclick = () => { clearArrivalRoute(); ++detailSeq; selectedStop = null; $('detail').innerHTML = emptyDetail(); loadStops(); };

    for (const l of d.lines) {
      const row = document.createElement('div');
      row.className = 'entry';
      row.innerHTML = `<div class="entry-head"><span class="entry-code">${colorChip(l)}${esc(l.code)}</span><span class="entry-dest">${esc(l.destination)}</span></div>
        <p class="muted">${l.headwayMinutes == null ? 'Sem faixa programada encontrada' : `Intervalo previsto: ${l.headwayMinutes} min · ${time(l.windowStart)}–${time(l.windowEnd)}`}</p>`;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ghost small';
      b.textContent = 'Ver no mapa';
      b.onclick = () => chooseLine(l,false,d.stop);
      row.append(b);
      $('stopLines').append(row);
    }

    bindStopActions();
    loadStops();
    loadArrivals(d.stop, seq);
    $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    if (seq === detailSeq) $('detail').innerHTML = '<p class="muted">Erro ao consultar este ponto. Tente outro.</p>';
  }
}

function busSignalInfo(capturedAt,now=Date.now(),failed=false,source='SPTrans'){
 const stamp=gpsTimestamp(capturedAt,now),info=freshness(stamp,now,source==='ARTESP'?[45,90]:[90,180]);
 if(stamp===null)return {...info,state:'bad',label:'GPS sem horário confirmado'};
 return failed&&info.state==='ok'?{...info,state:'warn',label:'Última posição conhecida'}:info;
}
function signalSvg(state){
 const bars=['<rect x="2" y="12" width="3" height="6" rx="1"/>','<rect x="8" y="7" width="3" height="11" rx="1"/>','<rect x="14" y="2" width="3" height="16" rx="1"/>'];
 return '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">'+bars.slice(0,state==='ok'?3:state==='warn'?2:1).join('')+'</svg>';
}
function arrivalKey(v){return JSON.stringify([v.code,v.prefix,v.direction]);}
function clearArrivalRoute(){
  if(!arrivalRoute)return;
  arrivalRoute=null;++routeSeq;++vehicleSeq;
  routeLayer?.clearLayers();clearVehicles();fleetLine=null;fleetFailed=false;
}
async function showArrivalRoute(v){
  if(!map||!selectedStop||!v.code||v.prefix==null||String(v.prefix)==='')return;
  if(arrivalRoute?.key===arrivalKey(v)){clearArrivalRoute();renderArrivals();refresh();return;}
  clearArrivalRoute();
  const seq=++routeSeq,detail=detailSeq,stop=selectedStop;
  const state={key:arrivalKey(v),vehicle:v,line:stopLineColors.get(v.code),status:'Buscando itinerário…'};
  arrivalRoute=state;selectedLine=null;++searchSeq;
  $('results').replaceChildren();$('only').checked=false;$('fleet').checked=true;
  routeLayer.clearLayers();clearVehicles();fleetLine=null;fleetFailed=false;
  renderArrivals();
  const current=()=>arrivalRoute===state&&seq===routeSeq&&detail===detailSeq&&selectedStop===stop&&(!$('explore').dataset.pane||$('explore').dataset.pane==='arrivals');
  if(Number.isFinite(stop.lat)&&Number.isFinite(stop.lon))L.circleMarker([stop.lat,stop.lon],{radius:9,color:'#fff',weight:3,fillColor:'#087f83',fillOpacity:1}).bindTooltip(esc(stop.name||'Ponto selecionado')).addTo(routeLayer);
  const fleet=loadVehicles();
  try{
    const lines=await api('/lines',{query:v.code});if(!current())return;
    const line=lines.find(l=>String(l.code)===String(v.code)&&(!l.source||l.source==='SPTrans'));
    if(!line)throw Error('Linha não encontrada');
    state.line=line;stopLineColors.set(v.code,line);
    const paths=await api('/lines/'+encodeURIComponent(line.id)+'/route');if(!current())return;
    const verified=arrivalRoutePaths(paths,v);
    if(!verified.length)state.status='Traçado indisponível.';
    else{
      for(const p of verified){
        L.polyline(p.points,{color:'#fff',weight:10,opacity:.9,interactive:false}).addTo(routeLayer);
        L.polyline(p.points,{color:lineColor(line),weight:6,opacity:.95,interactive:false}).addTo(routeLayer);
      }
      state.status='Itinerário programado · '+v.destination;
    }
  }catch{if(current())state.status='Itinerário indisponível para este ônibus.';}
  if(!current())return;
  renderArrivals();await fleet;if(!current())return;
  renderArrivals();
  const layers=[...routeLayer.getLayers(),...vehicleLayer.getLayers()];
  if(layers.length){const box=L.featureGroup(layers).getBounds();if(box.isValid())map.fitBounds(box,{padding:[28,28],maxZoom:17});}
  $('mapa')?.scrollIntoView({behavior:'smooth',block:'start'});
}
function vehicleDistanceToStop(v,now){
  if(!map||!selectedStop||fleetFailed)return null;
  const entry=[...trackedVehicles.values()].find(e=>String(e.vehicle.prefix)===String(v.prefix)&&String(e.vehicle.line)===String(v.code)&&Number(e.vehicle.direction)===Number(v.direction));
  if(!entry||freshness(gpsTimestamp(entry.vehicle.capturedAt,now),now,[90,180]).state!=='ok')return null;
  const p=entry.vehicle;
  if(![p.lat,p.lon,selectedStop.lat,selectedStop.lon].every(Number.isFinite))return null;
  return map.distance([p.lat,p.lon],[selectedStop.lat,selectedStop.lon]);
}
function renderArrivals() {
  const panel=$('arrivals'), snapshot=arrivalSnapshot;
  if (!panel || !selectedStop || !snapshot || snapshot.seq!==detailSeq) return;
  const {data,referenceAt,failed}=snapshot;
  if(data.status==='NO_VERIFIED_STOP'&&!data.arrivals?.length){panel.replaceChildren();panel.hidden=true;return;}
  panel.hidden=false;
  const now=Date.now();
  if(data.source==='ARTESP'||data.source==='Osasco'){const html='<div class="panel-head"><h3 class="panel-title">Próximas chegadas</h3>'+(data.source==='ARTESP'?'':'<span class="source-label">'+esc(data.source)+'</span>')+'</div>'+nearbyArrivalHtml(failed?{...data,arrivals:[]}:data,now);if(panel.innerHTML!==html)panel.innerHTML=html;return;}
  let html='<div class="panel-head"><h3 class="panel-title">Próximas chegadas</h3><span class="source-label">SPTrans · Olho Vivo</span></div>';
  if (data.reference) html+=`<p class="muted">Referência ${esc(data.reference)} · atualização a cada 30 s</p>`;
  if (failed) html+='<p class="arrival-warning">Sem atualização recente. Confira o horário original antes de confiar na previsão.</p>';
  else if (!['ONLINE','NO_PREDICTION'].includes(data.status)) html+=`<p class="arrival-warning">${esc(statusText[data.status] || data.status)}</p>`;
  const rows=(data.arrivals||[]).map(v=>{
    const target=arrivalTimestamp(data.reference,v.time,referenceAt);
    const gps=busSignalInfo(v.capturedAt,now,failed),quality=predictionInfo(referenceAt,v.capturedAt,failed,now);
    const info=quality.state==='bad'?{...gps,state:'bad',label:quality.label}:quality.state==='warn'&&gps.state==='ok'?{...gps,state:'warn',label:quality.label}:gps;
    const display=arrivalDisplay(target,info,now);
    return {v,target,info,display};
  }).filter(r=>Number.isFinite(r.target)&&r.target>=Math.floor(now/60000)*60000&&r.display.kind!=='expired').sort((a,b)=>{
    const rank=r=>r.display.kind==='countdown'?0:1;
    return rank(a)-rank(b)||(a.target??Infinity)-(b.target??Infinity);
  });
  if (!rows.length && !failed && ['ONLINE','NO_PREDICTION'].includes(data.status)) html+='<p class="muted" style="margin-top:8px">Nenhum veículo com previsão agora.</p>';
  if(arrivalAlert&&!arrivalAlert.fired){
    const row=rows.find(r=>arrivalKey(r.v)===arrivalAlert.key);
    if(row&&row.info.state==='ok'&&row.display.kind==='countdown'&&row.display.minutes<=5){
      arrivalAlert.fired=true;arrivalAlert.message='Linha '+row.v.code+' · '+(row.display.minutes===0?'chegando agora':row.display.minutes+' min previstos');
      if(document.visibilityState==='visible'&&navigator.vibrate)navigator.vibrate([180,100,180]);
    }
  }
  if(arrivalRoute){
    const entry=[...trackedVehicles.values()].find(e=>matchesArrivalVehicle(arrivalRoute.vehicle,e.vehicle));
    const gps=entry?vehicleInfo(entry.vehicle):null;
    const position=!entry?'GPS do veículo indisponível.':gps.state==='ok'?'Veículo localizado no mapa.':'Última posição conhecida · '+ageLabel(gps.age)+'.';
    html+='<p class="arrival-route-status" role="status">'+esc(arrivalRoute.status)+' · '+esc(position)+'</p><button type="button" class="arrival-route-btn" data-clear-arrival-route>Ocultar trajeto</button>';
  }
  if(arrivalAlert)html+='<div class="arrival-alert" role="status">'+(arrivalAlert.fired?'🔔 '+esc(arrivalAlert.message):'🔔 Alerta de 5 min ativo enquanto esta tela estiver aberta.')+'</div>';
  for (const {v,info,display} of rows) {
    const mins=display.minutes;
    const state=display.kind==='expired'?'bad':info.state;
    const eta=display.kind==='countdown'
      ? mins===0?'<b>agora</b>':`<b>${mins}</b><small>min</small>`
      : `<b>${esc(v.time||'—')}</b><small>previsto</small>`;
    const desc=display.kind==='expired'?'Previsão vencida':display.kind==='stale'?'Previsão antiga':display.kind==='uncertain'?'Chegada não confirmada':info.label;
    const tip=desc+' · '+ageLabel(info.age);
    const key=arrivalKey(v),active=arrivalAlert?.key===key,dist=vehicleDistanceToStop(v,now);
    const distLabel=dist===null?'':`<small>${dist<1000?Math.round(dist)+' m':(dist/1000).toFixed(1).replace('.',',')+' km'} do ponto em linha reta</small>`;
    const alertButton=display.kind==='countdown'||active?`<button type="button" class="arrival-alert-btn" aria-pressed="${active}" data-alert-key="${esc(key)}">${active?'Cancelar aviso':'Avisar em 5 min'}</button>`:'';
    const chip=stopLineColors.has(v.code)?colorChip(stopLineColors.get(v.code)):selectedLine?.code===v.code?colorChip(selectedLine):'';
    const routeActive=arrivalRoute?.key===key;
    const routeButton=`<button type="button" class="arrival-route-btn" aria-pressed="${routeActive}" data-route-key="${esc(key)}">${routeActive?'Ocultar trajeto':'Ver trajeto no mapa'}</button>`;
    html+=`<div class="arrival" data-arrival-key="${esc(key)}" data-route-active="${routeActive}"><span class="eta eta-${state}${mins===0?' now':''}" title="${esc(tip)}"><span class="eta-value">${eta}</span><span class="eta-signal">${signalSvg(state)}</span><span class="sr-only">${esc(tip)}</span></span><div class="arrival-main"><b>${chip}${esc(v.code)}</b> <span>${esc(v.destination)}</span><small class="arrival-confidence confidence-${state}">${esc(desc)} · ${esc(ageLabel(info.age))}</small>${distLabel}${routeButton}${alertButton}</div></div>`;
  }
  if (rows.length) html+='<p class="eta-legend"><span class="confidence-ok">Até 90 s</span><span class="confidence-warn">91–180 s</span><span class="confidence-bad">Acima de 180 s</span></p>';
  if(panel.innerHTML!==html){
    const active=document.activeElement;
    const focused=panel.contains(active)?active.dataset.alertKey||active.dataset.routeKey:null;
    const kind=active?.dataset?.routeKey?'routeKey':'alertKey';
    panel.innerHTML=html;
    if(focused){const replacement=[...panel.querySelectorAll('button[data-alert-key],button[data-route-key]')].find(b=>b.dataset[kind]===focused);replacement?.focus({preventScroll:true});}
  }
}
async function loadArrivals(stop, seq) {
  const regional=String(stop.id).startsWith('artesp:');
  if(regional&&regionalArrivalPending===seq)return;
  if(regional)regionalArrivalPending=seq;
  const request=++arrivalSeq;
  try {
    const a = await api((stop.official ? '/official-stops/' : '/stops/') + encodeURIComponent(stop.id) + '/arrivals',regional?{allLines:true,...(selectedLine?.source==='ARTESP'?{lineId:selectedLine.id}:{})}:{});
    if (request!==arrivalSeq || seq!==detailSeq || !$('arrivals')) return;
    const failed=!['ONLINE','NO_PREDICTION'].includes(a.status)&&!a.source;
    if (failed && arrivalSnapshot?.seq===seq && arrivalSnapshot.data.arrivals?.length) arrivalSnapshot={...arrivalSnapshot,failed:true};
    else arrivalSnapshot={seq,data:a,referenceAt:referenceTimestamp(a.reference),failed};
  } catch (e) {
    if (request!==arrivalSeq || seq!==detailSeq || !$('arrivals')) return;
    if (arrivalSnapshot?.seq===seq) arrivalSnapshot={...arrivalSnapshot,failed:true};
    else arrivalSnapshot={seq,data:{status:'UNAVAILABLE',arrivals:[]},referenceAt:null,failed:true};
  } finally {if(regional&&regionalArrivalPending===seq)regionalArrivalPending=null;}
  renderArrivals();
}

async function loadOfficial() {
  if (!map) return;
  const seq = ++officialSeq;
  officialLayer.clearLayers();
  if (!$('official').checked || map.getZoom() < 14) return;
  try {
    const data = await api('/official-stops', bounds());
    if (seq !== officialSeq) return;
    if (data.status !== 'ONLINE') { notice(statusText[data.status] || 'Pontos oficiais indisponíveis', 'warn'); return; }
    for (const s of data.stops) {
      L.marker([s.lat, s.lon], { icon: officialIcon() })
        .bindTooltip(esc(s.name) + ' · Olho Vivo')
        .on('click', () => showOfficial(s))
        .addTo(officialLayer);
    }
  } catch (e) {
    if (seq === officialSeq) notice('Erro nos pontos oficiais', 'warn');
  }
}

function showOfficial(s) {
  clearArrivalRoute();
  const seq = ++detailSeq;
  selectedStop = { ...s, official: true };
  stopLineColors=new Map();
  arrivalSnapshot = null;
  $('detail').innerHTML = `
    <div class="panel-head"><span class="panel-title">Ponto Olho Vivo · ${esc(s.id)}</span><button id="closeOfficial" type="button" class="icon-btn" aria-label="Fechar ponto">×</button></div>
    <h2 class="stop-name">${esc(s.name)}</h2>
    <p class="muted">${esc(s.description)}</p>
    ${stopActions()}
    <div id="arrivals" class="card arrivals"><p class="loading">Consultando previsão oficial…</p></div>
`;
  $('closeOfficial').onclick = () => { clearArrivalRoute(); ++detailSeq; selectedStop = null; $('detail').innerHTML = emptyDetail(); };
  bindStopActions();
  loadArrivals(selectedStop, seq);
  $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetView() {
  clearArrivalRoute();
  ++routeSeq; ++searchSeq; ++detailSeq;
  selectedLine = null; selectedStop = null;
  routeLayer?.clearLayers();
  stopLayer?.clearLayers();
  clearVehicles();
  ++nearbySeq;nearbyCards=[];nearbyPosition=null;nearbyAddress=null; $('nearbyStops').hidden=true;
  fleetLine = null;
  officialLayer?.clearLayers();
  locationLayer?.clearLayers();
  $('results').replaceChildren();
  $('detail').innerHTML = emptyDetail();
  $('only').checked = false;
  $('mapQuery').value = '';
  if (map) refresh();
}

$('searchHome').onsubmit = e => { e.preventDefault(); const q = $('homeQuery').value.trim(); if (q) search(q); };
$('searchMap').onsubmit = e => { e.preventDefault(); const q = $('mapQuery').value.trim(); if (q) search(q); };
$('near').onclick = () => locate();
$('locate').onclick = () => locate();
$('only').onchange = () => loadStops();
$('fleet').onchange = () => loadVehicles();
window.addEventListener('bso:regional-config',()=>{if(selectedLine?.source==='ARTESP'){++vehicleSeq;clearVehicles();fleetLine=null;loadVehicles();}});
$('official').onchange = () => loadOfficial();
$('reset').onclick = () => resetView();

document.addEventListener('keydown', e => {
  if (e.key !== '/' || $('explore').hidden) return;
  if (/^(input|textarea|select)$/i.test(document.activeElement?.tagName || '')) return;
  e.preventDefault();
  $('mapQuery').focus();
});

pollHealth();
setInterval(pollHealth, 30000);
renderFavorites();
renderQuickLinks();
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(()=>{});
setInterval(() => { renderHealth(); renderArrivals(); trackedVehicles.forEach(updateVehicleAppearance); for(const card of nearbyCards)if(card.data){const html=nearbyArrivalHtml(card.data);if(card.detail.innerHTML!==html)card.detail.innerHTML=html;} }, 5000);

const initialQuery = new URLSearchParams(location.search).get('q');
if (location.hash === '#mapa' || initialQuery) {
  start();
  if (initialQuery) search(initialQuery.trim());
}
