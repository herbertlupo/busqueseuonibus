'use strict';

const $ = id => document.getElementById(id);

let map, stopLayer, vehicleLayer, routeLayer, locationLayer, officialLayer;
let officialSeq = 0, selectedLine = null, selectedStop = null;
let stopSeq = 0, vehicleSeq = 0, searchSeq = 0, detailSeq = 0, routeSeq = 0;
let moveTimer, watching = false;
let healthSeq = 0, healthSnapshot = null, fleetFailed = false, fleetLine = null;
const trackedVehicles = new Map();
let arrivalSeq = 0, arrivalSnapshot = null, regionalArrivalPending = null;
let stopLineColors=new Map(), arrivalRoute=null, lineMapSelection=null;
let radar=null,radarPending=null,widgetStopKey=null,widgetSavedAt=0;const stopMarkers=new Map();
try{widgetStopKey=localStorage.getItem('bso.widgetStop.v1');}catch{}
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
 try{const stops=await api('/stops/nearby',{lat:pos[0],lon:pos[1],limit:12,...(window.BSO_MOBILE&&selectedLine?.source==='ARTESP'?{line:selectedLine.id,radius:1500}:{})});if(seq!==nearbySeq)return;el.replaceChildren();const h=document.createElement('h3');h.textContent='Pontos próximos';el.append(h);
 for(const s of visualStopGroups(stops,(a,b)=>map.distance(a,b)).sort((a,b)=>map.distance(pos,[a.lat,a.lon])-map.distance(pos,[b.lat,b.lon])).slice(0,2)){const btn=document.createElement('button');btn.type='button';btn.className='nearby-link';btn.textContent=s.name+' · '+Math.round(map.distance(pos,[s.lat,s.lon]))+' m em linha reta';btn.onclick=()=>{map.setView([s.lat,s.lon],17);showStop(s);};el.append(btn);const detail=document.createElement('div');detail.className='nearby-arrivals';detail.textContent='Consultando chegadas…';el.append(detail);nearbyCards.push({s,detail,data:null});}
 if(!nearbyCards.length){const p=document.createElement('p');p.className='muted';p.textContent='Nenhum ponto vinculado à linha nesta área.';el.append(p);}
 refreshNearbyArrivals();
 }catch{if(seq===nearbySeq)el.textContent='Não foi possível buscar pontos próximos.';}
}

function nearbyArrivalHtml(data,now=Date.now()){
 if(!data)return 'Consultando chegadas…';
 const referenceAt=referenceTimestamp(data.reference);
 const rows=(data.arrivals||[]).map(v=>{const regional=v.source==='ARTESP'||data.source==='ARTESP',scheduled=v.scheduled===true,info=scheduled?null:busSignalInfo(v.capturedAt,now,!!v.stale,regional?'ARTESP':'SPTrans');if(regional&&v.held&&info&&info.age!==null&&now-Date.parse(v.capturedAt)<=120000)Object.assign(info,{state:'warn',label:'Última estimativa válida'});const target=regional||v.estimated?Date.parse(v.etaAt):arrivalTimestamp(v.reference??data.reference,v.time,v.referenceAt??referenceAt);const mins=Number.isFinite(target)&&target>=now-(scheduled?0:60000)&&(scheduled||info.state!=='bad')?Math.max(0,Math.ceil((target-now)/60000)):null;return {v,info,mins,target,scheduled,regional};}).filter(r=>r.mins!==null||(!r.regional&&(!Number.isFinite(r.target)||r.target>=now-60000))).sort((a,b)=>(a.mins===null)-(b.mins===null)||a.target-b.target);
 if(!rows.length&&data.status==='NO_VERIFIED_STOP')return '';
 if(!rows.length)return 'Sem previsão recente para este ponto.';
 return rows.map(({v,info,mins,scheduled,target,regional})=>'<div class="nearby-eta"><strong>'+esc(v.code)+'</strong><span>'+esc(v.destination)+'</span><b class="'+(scheduled?'':'confidence-'+esc(info.state))+'" title="'+esc(scheduled?'Horário programado':info.label+' · '+ageLabel(info.age))+'">'+(scheduled?'':signalSvg(info.state)+' ')+(mins===null?'—':mins===0?'agora':regional&&mins>=60?time(target):mins+' min')+'</b>'+(scheduled?'<small>Programado</small>':'')+'</div>').join('');
}
async function refreshNearbyArrivals(){
 if(nearbyBusy||!nearbyCards.length||$('nearbyStops').hidden||document.visibilityState==='hidden'||($('explore').dataset.pane&&$('explore').dataset.pane!=='arrivals'))return;
 const seq=nearbySeq,cards=nearbyCards.slice(),lineId=selectedLine?.id;nearbyBusy=true;
 try{await Promise.all(cards.map(async card=>{let data;try{card.s=await resolveStopGroup(card.s);data=await fetchStopArrivals(card.s);}catch{data={status:'UNAVAILABLE',arrivals:[]};}if(seq===nearbySeq){card.data=data;card.detail.innerHTML=nearbyArrivalHtml(data);}}));}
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
  return text.normalize('NFC').replace(/\p{L}+/gu,word=>{
    if(!/[áàâãéêíóôõúüç]/iu.test(word)||word===word.toUpperCase()||word===word.toLowerCase()||!/\p{Lu}/u.test(word.slice(1)))return word;
    const lower=word.toLocaleLowerCase('pt-BR');return lower[0].toLocaleUpperCase('pt-BR')+lower.slice(1);
  }).replace(/\b[aá]gua\s+espraiada\b/giu,'Água Espraiada').replace(/(?<!\p{L})pra[cç]a\s+da\s+[aá]rvore(?!\p{L})/giu,'Praça da Árvore').replace(/(?<!\p{L})pra[cç]a\s+da\s+s[eé](?!\p{L})/giu,'Praça da Sé');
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
  DEGRADED: 'Última informação conhecida — sem atualização',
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

// Group physical stops without changing source IDs or coordinates.
function stopProvider(stop) {
 const source=String(stop.source||String(stop.id).split(':')[0]).toLowerCase();
 return source==='artesp'||source==='emtu'?'EMTU':source==='sptrans'||(!stop.source&&!String(stop.id).includes(':'))?'SPTrans':stop.source||source;
}
function stopAddressKey(stop){
 return repairTransitText(stop.name).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).map(w=>({avenida:'av',rua:'r',alameda:'al',praca:'pca',travessa:'tv',rodovia:'rod',estrada:'est'}[w]||w)).join(' ');
}
function stopMembers(stop){return stop?.members?.length?stop.members:stop?[stop]:[];}
function sameStop(a,b){return stopMembers(a).some(s=>stopMembers(b).some(t=>String(s.id)===String(t.id)));}
function hasRegionalStop(stop){return stopMembers(stop).some(s=>stopProvider(s)==='EMTU');}
// Match the physical boarding location, not the provider's stop ID.
// Different street numbers or explicit opposite directions must never merge.
function stopAddressParts(s){
 const text=stopAddressKey(s),description=stopAddressKey({name:s.description||''});
 const parse=value=>{
  const words=value.split(' '),streetStart=words.findIndex(w=>['av','r','al','pca','tv','rod','est'].includes(w));
  if(streetStart<0)return null;
  const rest=words.slice(streetStart),n=rest.findIndex(w=>/^\d+$/.test(w));
  return {street:(n<0?rest:rest.slice(0,n)).join(' '),number:n<0?'':rest[n]};
 };
 const a=parse(text)||parse(description);
 const direction=(text+' '+description).match(/\b(?:sentido|direcao)\s+(ida|volta|centro|bairro|norte|sul|leste|oeste)\b/)?.[1]||'';
 return {text,street:a?.street||'',number:a?.number||'',direction};
}
function stopPairDistance(a,b,distance){
 const d=distance([a.lat,a.lon],[b.lat,b.lon]),x=stopAddressParts(a),y=stopAddressParts(b);
 const cross=stopProvider(a)!==stopProvider(b)&&[stopProvider(a),stopProvider(b)].every(p=>p==='SPTrans'||p==='EMTU');
 if(x.direction&&y.direction&&x.direction!==y.direction)return Infinity;
 if(x.street&&y.street&&x.street!==y.street)return Infinity;
 if(x.number&&y.number&&x.number!==y.number)return Infinity;
 // Preserve the legacy numeric conflict protection even for names without a street type.
 const an=x.text.match(/\d+/g)||[],bn=y.text.match(/\d+/g)||[];
 if(an.length&&bn.length&&an.join(',')!==bn.join(','))return Infinity;
 const exact=x.text&&x.text===y.text,street=x.street&&x.street===y.street,number=street&&x.number&&x.number===y.number;
 if(number&&d<=35)return d;
 if(exact&&d<=15)return d;
 if(cross&&street&&d<=22)return d;
 // Names may describe the shelter in one feed and a landmark in the other.
 // Only very close cross-provider points with no address conflict are eligible.
 if(cross&&d<=15)return d;
 return Infinity;
}
function groupMapStops(stops,distance){
 const valid=[...new Map(stops.flatMap(stopMembers).filter(s=>s.id!=null&&Number.isFinite(s.lat)&&Number.isFinite(s.lon)).map(s=>[String(s.id),s])).values()];
 const groups=[],grid=new Map(),step=.00035;
 for(const s of valid.sort((a,b)=>Number(stopProvider(b)==='SPTrans')-Number(stopProvider(a)==='SPTrans')||String(a.id).localeCompare(String(b.id)))){
  const x=Math.floor(s.lat/step),y=Math.floor(s.lon/step),candidates=[];
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)for(const g of grid.get((x+i)+':'+(y+j))||[]){
   const ds=g.map(a=>stopPairDistance(a,s,distance));
   if(ds.every(Number.isFinite))candidates.push({g,d:Math.min(...ds)});
  }
  candidates.sort((a,b)=>a.d-b.d);
  // Do not guess when two distinct stops are almost equally plausible.
  const best=candidates[0],ambiguous=candidates[1]&&candidates[1].d-best.d<4;
  if(best&&!ambiguous)best.g.push(s);else{const g=[s],k=x+':'+y;groups.push(g);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(g);}
 }
 return groups;
}
function unifiedStops(stops,distance){return groupMapStops(stops,distance).map(members=>({...members[0],members}));}
// Visual grouping is independent of physical stop identity.
// A 25 m compact group can include different addresses, providers or directions.
// Complete-link distance prevents a chain of nearby stops swallowing a street.
const VISUAL_STOP_RADIUS=25;
function visualStopGroups(stops,distance){
 const physical=unifiedStops(stops,distance),groups=[],grid=new Map(),step=.00035;
 for(const p of physical){
  const x=Math.floor(p.lat/step),y=Math.floor(p.lon/step),candidates=[];
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)for(const g of grid.get((x+i)+':'+(y+j))||[]){
   const distances=g.flatMap(q=>stopMembers(q).flatMap(a=>stopMembers(p).map(b=>distance([a.lat,a.lon],[b.lat,b.lon]))));
   if(distances.every(d=>Number.isFinite(d)&&d<=VISUAL_STOP_RADIUS))candidates.push({g,d:Math.max(...distances)});
  }
  candidates.sort((a,b)=>a.d-b.d);
  if(candidates.length)candidates[0].g.push(p);else{const g=[p],key=x+':'+y;groups.push(g);if(!grid.has(key))grid.set(key,[]);grid.get(key).push(g);}
 }
 return groups.map(g=>({...g[0],members:g.flatMap(stopMembers),boardingGroups:g.map(p=>({id:p.id,members:stopMembers(p)}))}));
}
function boardingGroupId(group,id){
 return group?.boardingGroups?.find(g=>g.members.some(s=>String(s.id)===String(id)))?.id??id;
}
function multipleBoardingGroups(group){return (group?.boardingGroups?.length||0)>1;}
function mapStopMarkers(stops,distance){return visualStopGroups(stops,distance).map(stop=>({stop,position:[stop.lat,stop.lon]}));}
async function resolveStopGroup(stop){
 const lat=stop.lat,lon=stop.lon;if(!map||!Number.isFinite(lat)||!Number.isFinite(lon)||stop.official)return stop;
 let nearby=[];try{nearby=await api('/stops',{south:lat-.00045,north:lat+.00045,west:lon-.0005,east:lon+.0005});}catch{}
 const found=visualStopGroups([...stopMembers(stop),...nearby],(a,b)=>map.distance(a,b)).find(s=>stopMembers(s).some(m=>String(m.id)===String(stop.id)));
 return found&&stopMembers(stop).every(m=>stopMembers(found).some(n=>String(n.id)===String(m.id)))?found:stop;
}
const STOP_PIN_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/></svg>';
const stopIcon = selected => {
 const size=selected?28:22;
 return L.divIcon({className:'stop-marker'+(selected?' is-selected':''),html:STOP_PIN_SVG,iconSize:[size,size],iconAnchor:[size/2,size/2]});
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
      if((arrivalRoute?.vehicle.source||selectedLine?.source)!=='ARTESP')loadVehicles();
      if(selectedStop&&!hasRegionalStop(selectedStop))loadArrivals(selectedStop,detailSeq);
      if(selectedLine?.source!=='ARTESP')refreshNearbyArrivals();
    },30000);
    const refreshRegional=()=>{if(document.visibilityState==='hidden')return;if(radar||(arrivalRoute?.vehicle.source||selectedLine?.source)==='ARTESP')loadVehicles();if(nearbyCards.some(c=>hasRegionalStop(c.s)))refreshNearbyArrivals();if(hasRegionalStop(selectedStop))loadArrivals(selectedStop,detailSeq);};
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
  if (arrivalRoute){stopLayer.clearLayers();stopMarkers.clear();return;}
  if (map.getZoom() < 14) { stopLayer.clearLayers();stopMarkers.clear();notice('Aproxime o mapa para ver os pontos.', 'warn'); return; }
  try {
    const filter = $('only').checked && selectedLine ? { line: selectedLine.id } : {};
    const restricted=$('only').checked&&selectedLine&&lineMapSelection?.line===selectedLine;
    let stops;
    if(restricted){
      // Never fall back to unrelated or opposite-direction stops while loading the itinerary.
      if(!lineMapSelection.paths){stopLayer.clearLayers();stopMarkers.clear();return;}
      const area=bounds(),unique=new Map();
      for(const path of lineMapSelection.paths)for(const s of path.stops||[]){
        if(s.lat>=area.south&&s.lat<=area.north&&s.lon>=area.west&&s.lon<=area.east)unique.set(String(s.id),s);
      }
      stops=[...unique.values()];
    }else stops = await api('/stops', { ...bounds(), ...filter });
    if (seq !== stopSeq) return;
    const pins=mapStopMarkers(stops,(a,b)=>map.distance(a,b));
    notice(pins.length + ' pontos nesta área' + (stops.length === 3000 ? ' · aproxime para ver todos' : ''));
    const seenPins=new Set();
    for (const {stop,position} of pins) {
      const title=repairTransitText(stop.name),selected=sameStop(stop,selectedStop);
      const key=String(stop.id);seenPins.add(key);let entry=stopMarkers.get(key);
      if(!entry||!stopLayer.hasLayer(entry.marker)){const marker=L.marker(position,{icon:stopIcon(selected),title,alt:title,zIndexOffset:selected?100:0}).addTo(stopLayer);entry={marker,stop,selected};marker.on('click',()=>showStop(entry.stop));stopMarkers.set(key,entry);}
      else{entry.stop=stop;entry.marker.setLatLng(position);if(entry.selected!==selected){entry.selected=selected;entry.marker.setIcon(stopIcon(selected));entry.marker.setZIndexOffset(selected?100:0);}}

    }
    for(const [key,entry] of stopMarkers)if(!seenPins.has(key)){stopLayer.removeLayer(entry.marker);stopMarkers.delete(key);}
  } catch (e) {
    if (seq === stopSeq) notice('Não foi possível carregar os pontos. Aproxime ou tente novamente.', 'warn');
  }
}

function lineColor(line) { return /^#[0-9a-f]{6}$/i.test(line?.color || '') ? line.color : '#193b64'; }
function colorChip(line) { return '<i class="line-color" style="--line-color:'+lineColor(line)+'" aria-hidden="true"></i>'; }
function vehicleIcon(v={}) {
  return L.divIcon({
    className: 'vehicle-marker',
    html: '<span class="vehicle-glyph" style="--line-color:'+lineColor(radar?stopLineColors.get(v.line):arrivalRoute?.line||selectedLine)+'">'+BUS_SVG+'</span>'+(Number.isFinite(v.heading)?'<span class="vehicle-heading" style="transform:rotate('+Number(v.heading.toFixed(0))+'deg)" aria-hidden="true">▲</span>':''),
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
  return `<div class="popup"><b>${esc(v.line)}</b><span>${esc(v.destination)}</span>${v.accessible===true?'<small>♿ Veículo acessível</small>':''}${v.possibleDeviation?'<small class="gps-warning">Possível desvio · não confirmado</small>':''}<span class="gps-label">GPS do veículo: ${esc(info.label)} · ${esc(ageLabel(info.age))}</span></div>`;
}
function updateVehicleAppearance(entry) {
  const info = vehicleInfo(entry.vehicle);
  if(entry.vehicle.source==='ARTESP')entry.marker.setOpacity(entry.vehicle.lastKnown||fleetFailed?0.55:1);
  const heading=Number.isFinite(entry.vehicle.heading)?Math.round(entry.vehicle.heading):null;if(entry.heading!==heading){entry.heading=heading;entry.marker.setIcon(vehicleIcon(entry.vehicle));}
  if (entry.marker.isPopupOpen()) entry.marker.setPopupContent(vehiclePopup(entry.vehicle, info));
}
function clearVehicles() {
  vehicleLayer?.clearLayers();
  trackedVehicles.clear();
}
async function loadVehicles() {
  if (!map) return;
  if(radar&&$('fleet').checked)return loadRadar();
  const seq = ++vehicleSeq;
  if(selectedLine?.source==='ARTESP'&&document.visibilityState==='hidden')return;
  const target=arrivalRoute?.vehicle;
  const line=target?.code||selectedLine?.code;
  const fleetKey=target?arrivalKey(target):JSON.stringify([selectedLine?.id,line,selectedLine?.direction,selectedLine?.destination]);
  if ((!target&&!$('fleet').checked) || !line) {
    clearVehicles(); fleetLine = null; fleetFailed = false; const fleetStatus=$('regionalFleetStatus');if(fleetStatus)fleetStatus.textContent='Ônibus no mapa desativados.';return;
  }
  if (fleetLine !== fleetKey) {
    clearVehicles(); fleetLine = fleetKey; fleetFailed = false;
  }
  try {
    const data=await (target?api('/vehicles',{line,prefix:String(target.prefix),...(target.source==='ARTESP'?{lineId:target.catalogLineId||arrivalRoute?.line?.id}:{})}):api('/vehicles', { ...(selectedLine?.source==='ARTESP'?{lineId:selectedLine.id}:bounds()), line }));
    if (seq !== vehicleSeq) return;
    const fleetStatus=$('regionalFleetStatus');
    if(fleetStatus && selectedLine?.source==='ARTESP' && !target){
      const count=data.vehicles?.length||0;
      fleetStatus.textContent=data.status==='SCHEDULE_ONLY'?'EMTU: GPS indisponível para esta linha.'
        :data.status==='DEGRADED'?(count?'ARTESP: '+count+' ônibus com última posição conhecida (GPS sem atualização).':'ARTESP: GPS sem atualização; nenhuma posição válida nesta área.')
        :data.status!=='ONLINE'?'EMTU: serviço GPS indisponível ('+({NETWORK:'falha de conexão',INVALID_FORMAT:'resposta inválida',CLOCK_SKEW:'horário do dispositivo ou servidor divergente',LINE_NOT_FOUND:'linha ausente na resposta',LINE_UNAVAILABLE:'linha indisponível no CCM',INVALID_ENDPOINT:'endereço inválido',INTERNAL:'erro interno'}[data.reason]||(/^HTTP_\d{3}$/.test(data.reason||'')?data.reason.replace('_',' '):'sem diagnóstico'))+').'
        :count?'':'EMTU: nenhuma posição GPS recente para esta linha.';
      if(['HTTP_401','HTTP_403'].includes(data.reason)){
        fleetStatus.textContent='EMTU: acesso ao GPS recusado ('+data.reason.replace('_',' ')+'). Consulte a linha '+selectedLine.code+' no mapa oficial. ';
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
      // A line view shows the whole fleet, regardless of GPS destination labels.
      if(!target&&!vehicleMatchesSelectedLine(v,selectedLine))continue;
      if(!Number.isFinite(v.lat)||!Number.isFinite(v.lon))continue;
      const key = String(v.prefix) + ':' + String(v.direction);
      seen.add(key);
      let entry = trackedVehicles.get(key);
      if (!entry) {
        const info = vehicleInfo(v);
        const marker = L.marker([v.lat, v.lon], {icon:vehicleIcon(v),zIndexOffset:500})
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
    if(arrivalRoute&&target===arrivalRoute.vehicle){
      if(!arrivalRoute.gpsFocused){const entry=[...trackedVehicles.values()].find(e=>matchesArrivalVehicle(target,e.vehicle));if(entry){arrivalRoute.gpsFocused=true;map.setView([entry.vehicle.lat,entry.vehicle.lon],17,{animate:false});}}
      renderArrivals();
    }
  } catch (e) {
    if (seq === vehicleSeq) {
      const fleetStatus=$('regionalFleetStatus');if(fleetStatus)fleetStatus.textContent='EMTU: não foi possível consultar o GPS.';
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
  clearRadar();clearArrivalRoute();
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
  clearRadar();clearArrivalRoute();
  const seq = ++routeSeq;
  selectedLine = line;
  const focus=focusStop&&Number.isFinite(focusStop.lat)&&Number.isFinite(focusStop.lon);
  if(focus)fit=false;else if(line.source==='ARTESP')fit=true;
  lineMapSelection=focus?{line,paths:null}:null;
  if(focus){$('only').checked=true;$('official').checked=false;++stopSeq;++officialSeq;stopLayer.clearLayers();officialLayer.clearLayers();}
  if(nearbyPosition&&!$('nearbyStops').hidden)showNearby(nearbyPosition,nearbyAddress);
  clearEmptyDetail();
  $('results').innerHTML = `
    <div class="panel-head"><span class="panel-title">Linha selecionada</span><button id="clearLine" type="button" class="icon-btn" title="Remover seleção" aria-label="Remover seleção">×</button></div>
    <div class="selected-line"><span class="line-code">${colorChip(line)}${esc(line.code)}</span><div><h2>${esc(line.destination||line.name)}</h2><p>${esc(line.source==='ARTESP' ? 'EMTU / ARTESP · Ônibus metropolitano' : line.id !== line.code ? 'Código interno ' + line.id : 'Posições ao vivo no mapa')}</p></div></div>
    ${line.source==='ARTESP'?'<p id="regionalFleetStatus" class="muted" role="status">ARTESP: consultando disponibilidade do GPS…</p>':''}
    <button id="fitRoute" type="button" class="btn ghost full">Ver itinerário no mapa</button>
    <button id="favoriteLine" type="button" class="btn ghost full" aria-pressed="false">☆ Favoritar linha</button>
    <a class="btn ghost full" href="${line.source==='ARTESP'?'https://www.emtu.sp.gov.br/emtu/home/alteracoesOperacionais.htm':'https://www.sptrans.com.br/busca/?busca='+encodeURIComponent(line.code)}" target="_blank" rel="noopener noreferrer">Consultar avisos oficiais</a>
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
    const paths = await api('/lines/' + encodeURIComponent(line.id) + '/route',focus||window.BSO_MOBILE?{withStops:true}:{});
    if (seq !== routeSeq) return;
    const displayed=focus?selectedDirectionPaths(paths,line,focusStop):paths;
    if(focus&&lineMapSelection?.line===line){lineMapSelection.paths=displayed;loadStops();}
    for (const p of displayed) {
      if (p.points.length) {
        L.polyline(p.points, {
          color: lineColor(line),
          dashArray: p.direction === '0' ? null : '9 7',
          weight: 5, opacity: .85, interactive: false
        }).addTo(routeLayer);
      }
    }
    if(window.BSO_MOBILE&&displayed.length)renderLineStops(line,displayed,seq);
    const box = L.featureGroup(routeLayer.getLayers()).getBounds();
    $('fitRoute').onclick = () => { if (box.isValid()) map.fitBounds(box, { padding: [24, 24] }); };
    if (fit && box.isValid()) map.fitBounds(box, { padding: [24, 24] });
  } catch (e) {
    if (seq === routeSeq) $('results').insertAdjacentHTML('beforeend', '<p class="muted">Itinerário indisponível para esta linha.</p>');
  }
}

function renderLineStops(line,paths,seq){
 const unique=new Map();for(const p of paths)for(const stop of p.stops||[])if(!unique.has(stop.id))unique.set(stop.id,stop);
 if(!unique.size)return;
 const details=document.createElement('details');details.className='line-stop-times';
 const title=document.createElement('summary');title.textContent='Previsões por parada ('+unique.size+')';details.append(title);
 const list=document.createElement('div');details.append(list);
 let offset=0,stops=[...unique.values()];
 function page(){
  list.querySelector('.more-stops')?.remove();
  for(const stop of stops.slice(offset,offset+20)){
   const button=document.createElement('button');button.type='button';button.className='nearby-link';button.textContent=stop.name;
   const eta=document.createElement('small');eta.className='muted';
   button.onclick=async()=>{
    if(seq!==routeSeq)return;button.disabled=true;eta.textContent='Consultando…';
    try{const data=await api('/stops/'+encodeURIComponent(stop.id)+'/arrivals',line.source==='ARTESP'?{lineId:line.id}:{recover:true});
     if(seq!==routeSeq)return;
     const rows=(data.arrivals||[]).filter(v=>String(v.code)===String(line.code)&&(v.source||'SPTrans')===(line.source||'SPTrans')&&(!line.destination||routeDestinationKey(v.destination)===routeDestinationKey(line.destination)));
     eta.textContent=rows.slice(0,4).map(v=>(v.etaAt?time(v.etaAt):v.time||'—')+(v.scheduled?' programado':v.estimated?' estimado':' ao vivo')).join(' · ')||'Sem previsão disponível';
    }catch{eta.textContent='Previsão indisponível';}finally{button.disabled=false;}
   };
   const row=document.createElement('div');row.append(button,eta);list.append(row);
  }
  offset+=20;if(offset<stops.length){const more=document.createElement('button');more.type='button';more.className='btn ghost small more-stops';more.textContent='Mais paradas';more.onclick=page;list.append(more);}
 }
 details.addEventListener('toggle',()=>{if(details.open&&!offset)page();});$('results').append(details);
}
const time = v => {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d)) return '—';
  return d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
};

function favoriteKey(stop) { return (stop.official ? 'official:' : 'gtfs:') + stop.id; }
function isFavorite(stop) { return favoriteStops.some(s => s.official||stop.official?favoriteKey(s)===favoriteKey(stop):sameStop(s,stop)); }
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
        else showStop(stop);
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
  const next=saved?favoriteStops.filter(s=>s.official||stop.official?favoriteKey(s)!==favoriteKey(stop):!sameStop(s,stop)):[...favoriteStops,{...stop,id:String(stop.id),name:String(stop.name||stop.id)}];
  try{localStorage.setItem(FAVORITE_KEY,JSON.stringify(next));}catch{notice('Não foi possível salvar os favoritos neste navegador.','warn');return false;}
  favoriteStops=next;renderFavorites();return true;
}
function bindStopActions() {
  $('arrivals').onclick=e=>{
    if(!arrivalSnapshot||!selectedStop)return;
    if(e.target.closest('[data-clear-arrival-route]')){clearArrivalRoute();renderArrivals();refresh();return;}
    const row=e.target.closest('[data-arrival-key]');
    const v=row&&arrivalSnapshot.data.arrivals?.find(v=>arrivalKey(v)===row.dataset.arrivalKey);
    if(v)showArrivalRoute(v);
  };
  $('favoriteStop').onclick=()=>{if(selectedStop)toggleFavoriteStop(selectedStop);};
  $('refreshArrivals').onclick=()=>{ if(selectedStop) loadArrivals(selectedStop,detailSeq); };
  const radarButton=$('stopRadar'),widgetButton=$('stopWidget');if(radarButton){radarButton.hidden=!window.BSO_MOBILE?.stopFleet||selectedStop?.official;radarButton.onclick=toggleRadar;}if(widgetButton){widgetButton.hidden=!window.BSO_MOBILE?.saveWidget;widgetButton.onclick=saveStopWidget;}
  renderFavorites();
}
function clearRadar(){
 if(!radar)return;radar=null;++vehicleSeq;clearVehicles();fleetLine=null;
 const button=$('stopRadar');if(button){button.textContent='Radar do ponto';button.setAttribute('aria-pressed','false');}
 const status=$('stopRadarStatus');if(status)status.textContent='';
}
async function loadRadar(){
 const state=radar;if(!state||radarPending===state)return;
 radarPending=state;
 try{
  const data=await window.BSO_MOBILE.stopFleet(stopMembers(state.stop).map(s=>s.id));
  if(radar!==state||!$('fleet').checked)return;
  const seen=new Set();fleetFailed=false;
  for(const v of data.vehicles||[]){
   if(!Number.isFinite(v.lat)||!Number.isFinite(v.lon))continue;
   const key=JSON.stringify([v.source||'SPTrans',v.line,v.prefix,v.direction]);seen.add(key);
   let entry=trackedVehicles.get(key);
   if(!entry){const marker=L.marker([v.lat,v.lon],{icon:vehicleIcon(v),zIndexOffset:500}).bindPopup(()=>vehiclePopup(trackedVehicles.get(key)?.vehicle||v,vehicleInfo(trackedVehicles.get(key)?.vehicle||v))).addTo(vehicleLayer);entry={marker,vehicle:v};trackedVehicles.set(key,entry);}
   else{entry.vehicle=v;entry.marker.setLatLng([v.lat,v.lon]);}
   updateVehicleAppearance(entry);
  }
  for(const [key,entry] of trackedVehicles)if(!seen.has(key)){vehicleLayer.removeLayer(entry.marker);trackedVehicles.delete(key);}
  const status=$('stopRadarStatus');if(status)status.textContent=seen.size+' ônibus das linhas deste ponto · '+data.available+'/'+data.total+' linhas consultadas com GPS disponível'+(data.available<data.total?' · cobertura parcial':'')+'.';
 }catch{if(radar===state){const status=$('stopRadarStatus');if(status)status.textContent='GPS indisponível no momento.';}}
 finally{if(radarPending===state)radarPending=null;}
}
function toggleRadar(){
 if(!selectedStop||!window.BSO_MOBILE?.stopFleet)return;
 if(radar){clearRadar();refresh();return;}
 clearArrivalRoute();++routeSeq;++vehicleSeq;selectedLine=null;lineMapSelection=null;routeLayer.clearLayers();clearVehicles();fleetLine=null;
 $('results').replaceChildren();$('only').checked=false;$('fleet').checked=true;
 radar={stop:selectedStop};$('stopRadar').textContent='Fechar radar';$('stopRadar').setAttribute('aria-pressed','true');
 $('stopRadarStatus').textContent='Consultando linhas…';
 map.setView([selectedStop.lat,selectedStop.lon],15,{animate:false});$('mapa')?.scrollIntoView({block:'start'});loadRadar();
}
async function publishWidgetSnapshot(stop,data){
 if(!window.BSO_MOBILE?.saveWidget||!stop||!['ONLINE','NO_PREDICTION','SCHEDULE_ONLY'].includes(data?.status))return false;
 const now=Date.now(),rows=(data.arrivals||[]).map(v=>({v,t:v.scheduled||v.estimated||v.source==='ARTESP'?Date.parse(v.etaAt):arrivalTimestamp(v.reference,v.time,v.referenceAt)})).filter(x=>!x.v.stale&&Number.isFinite(x.t)&&x.t>=now).sort((a,b)=>a.t-b.t).slice(0,4);
 const text=rows.map(({v,t})=>v.code+' · '+time(t)+(v.scheduled?' (programado)':' (última consulta)')).join('\n')||'Sem previsão na última consulta.';
 await window.BSO_MOBILE.saveWidget({title:stop.name,rows:text,stopId:String(stop.id)});widgetSavedAt=now;return true;
}
async function saveStopWidget(){
 const stop=selectedStop;if(!stop||!window.BSO_MOBILE?.saveWidget)return;
 const seq=detailSeq,button=$('stopWidget');if(!button)return;button.disabled=true;
 try{
  const data=await fetchStopArrivals(stop,true);if(seq!==detailSeq)return;
  if(!await publishWidgetSnapshot(stop,data)){notice('Previsão indisponível; consulte novamente antes de salvar o widget.','warn');return;}
  widgetStopKey=String(stop.id);try{localStorage.setItem('bso.widgetStop.v1',widgetStopKey);}catch{}
  if(seq===detailSeq)notice('Widget salvo. Adicione BusqueSeuÔnibus à tela inicial do Android.','ok');
 }catch{notice('Widget indisponível nesta versão.','warn');}
 finally{button.disabled=false;}
}
const stopActions = () => '<div class="quick stop-actions"><button id="favoriteStop" type="button" class="btn ghost small" aria-pressed="false">☆ Favoritar ponto</button><button id="refreshArrivals" type="button" class="btn ghost small">↻ Atualizar previsões</button><button id="stopRadar" type="button" class="btn ghost small" aria-pressed="false" hidden>Radar do ponto</button><button id="stopWidget" type="button" class="btn ghost small" hidden>Widget</button></div><p id="stopRadarStatus" class="muted" role="status"></p>';

async function showStop(id) {
  clearRadar();clearArrivalRoute();
  const seq = ++detailSeq;
  selectedStop = null;
  $('detail').innerHTML = '<p class="loading">Carregando ponto…</p>';
  try {
    const seed=typeof id==='object'?id:(await api('/stops/'+encodeURIComponent(id))).stop;
    const grouped=await resolveStopGroup(seed);
    const details=await Promise.allSettled(stopMembers(grouped).map(s=>api('/stops/'+encodeURIComponent(s.id))));
    const valid=details.filter(r=>r.status==='fulfilled').map(r=>r.value);if(!valid.length)throw Error('Ponto indisponível');
    const lines=new Map();for(const detail of valid)for(const l of detail.lines||[]){const key=JSON.stringify([l.id,l.direction,l.destination,multipleBoardingGroups(grouped)?boardingGroupId(grouped,detail.stop.id):null]);if(!lines.has(key))lines.set(key,{...l,boardingStop:detail.stop});}
    const d={stop:grouped,lines:[...lines.values()]};
    if (seq !== detailSeq) return;
    selectedStop = d.stop;
    arrivalSnapshot = null;
    stopLineColors=new Map(d.lines.map(l=>[l.code,l]));

    $('detail').innerHTML = `
      <div class="panel-head stop-detail-heading"><h2 class="stop-name">${esc(d.stop.name)}</h2><button id="closeStop" type="button" class="icon-btn" aria-label="Fechar ponto">×</button></div>
      ${multipleBoardingGroups(d.stop)?`<p class="muted grouped-stop-note">${d.stop.boardingGroups.length} paradas próximas agrupadas · confira o local de embarque.</p>`:'' }
      ${stopActions()}
      <div id="arrivals" class="card arrivals"><p class="loading">Consultando previsão oficial…</p></div>
      <div class="section-head"><h3>Linhas neste ponto</h3><span class="count">${d.lines.length} ${d.lines.length === 1 ? 'sentido' : 'sentidos'}</span></div>
      <div id="stopLines"></div>`;

    $('closeStop').onclick = () => { clearRadar();clearArrivalRoute(); ++detailSeq; selectedStop = null; $('detail').innerHTML = emptyDetail(); refresh(); };

    for (const l of d.lines) {
      const row = document.createElement('div');
      row.className = 'entry';
      row.innerHTML = `<div class="entry-head"><span class="entry-code">${colorChip(l)}${esc(l.code)}</span><span class="entry-dest">${esc(l.destination)}</span></div>
        ${multipleBoardingGroups(d.stop)?`<p class="muted boarding-address">Embarque: ${esc(l.boardingStop.name)}</p>`:''}<p class="muted">${l.headwayMinutes == null ? 'Sem faixa programada encontrada' : `Intervalo previsto: ${l.headwayMinutes} min · ${time(l.windowStart)}–${time(l.windowEnd)}`}</p>`;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ghost small';
      b.textContent = 'Ver no mapa';
      b.onclick = () => chooseLine(l,false,l.boardingStop||d.stop);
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
function arrivalKey(v){return JSON.stringify([v.source||'SPTrans',v.catalogLineId||v.code,v.prefix??v.etaAt,v.direction,v.boardingGroupId??null]);}
function clearArrivalRoute(){
  if(!arrivalRoute)return;
  arrivalRoute=null;++routeSeq;++vehicleSeq;
  $('only').checked=false;
  routeLayer?.clearLayers();clearVehicles();fleetLine=null;fleetFailed=false;
}
async function showScheduledArrival(v){
  if(!map||!selectedStop||!v.code||v.scheduled!==true)return;
  const selection=selectedStop,detail=detailSeq,seq=++routeSeq;
  const stop=stopMembers(selection).find(s=>String(s.id)===String(v.boardingStopId))||selection;
  try{
    const data=await api('/stops/'+encodeURIComponent(stop.id));
    if(detail!==detailSeq||seq!==routeSeq||selectedStop!==selection)return;
    const line=scheduledArrivalLine(data.lines,v);
    if(!line){notice('Itinerário programado não encontrado para este ponto e sentido.','warn');return;}
    await chooseLine(line,false,data.stop||stop);
  }catch{
    if(detail===detailSeq&&seq===routeSeq&&selectedStop===selection)notice('Não foi possível consultar o itinerário programado.','warn');
  }
}
async function showArrivalRoute(v){
  if(v.scheduled===true)return showScheduledArrival(v);
  clearRadar();
  if(!map||!selectedStop||!v.code||v.prefix==null||String(v.prefix)==='')return;
  if(arrivalRoute?.key===arrivalKey(v)){clearArrivalRoute();renderArrivals();refresh();return;}
  clearArrivalRoute();
  const seq=++routeSeq,detail=detailSeq,selection=selectedStop,stop=stopMembers(selection).find(s=>String(s.id)===String(v.boardingStopId))||selection;
  const state={key:arrivalKey(v),vehicle:v,line:stopLineColors.get(v.code),status:'Buscando itinerário…'};
  arrivalRoute=state;selectedLine=null;lineMapSelection=null;++searchSeq;++stopSeq;++officialSeq;
  stopLayer.clearLayers();officialLayer.clearLayers();
  $('results').replaceChildren();$('only').checked=true;$('fleet').checked=true;
  routeLayer.clearLayers();clearVehicles();fleetLine=null;fleetFailed=false;
  renderArrivals();
  const current=()=>arrivalRoute===state&&seq===routeSeq&&detail===detailSeq&&selectedStop===selection&&(!$('explore').dataset.pane||$('explore').dataset.pane==='arrivals');
  if(Number.isFinite(stop.lat)&&Number.isFinite(stop.lon))L.circleMarker([stop.lat,stop.lon],{radius:9,color:'#fff',weight:3,fillColor:'#087f83',fillOpacity:1}).bindTooltip(esc(stop.name||'Ponto selecionado')).addTo(routeLayer);
  const fleet=loadVehicles();
  try{
    const lines=await api('/lines',{query:v.code});if(!current())return;
    const line=lines.find(l=>v.catalogLineId&&l.id===v.catalogLineId)||lines.find(l=>String(l.code)===String(v.code)&&(v.source==='ARTESP'?l.source==='ARTESP':!l.source||l.source==='SPTrans'));
    if(!line)throw Error('Linha não encontrada');
    state.line=line;stopLineColors.set(v.code,line);
    const paths=await api('/lines/'+encodeURIComponent(line.id)+'/route',{withStops:true});if(!current())return;
    const verified=arrivalItineraryPaths(paths.filter(p=>v.gtfsDirection==null||String(p.direction)===String(v.gtfsDirection)),v,stop);
    if(!verified.length)state.status='Traçado indisponível.';
    else{
      for(const p of verified){
        L.polyline(p.points,{color:'#fff',weight:10,opacity:.9,interactive:false}).addTo(routeLayer);
        L.polyline(p.points,{color:lineColor(line),weight:6,opacity:.95,interactive:false}).addTo(routeLayer);
      }
      const seenStops=new Set();
      for(const p of verified)for(const s of p.stops||[]){
        if(!s||seenStops.has(s.id)||String(s.id)===String(stop.id)||!Number.isFinite(s.lat)||!Number.isFinite(s.lon))continue;
        seenStops.add(s.id);
        L.circleMarker([s.lat,s.lon],{radius:5,color:lineColor(line),weight:2,fillColor:'#fff',fillOpacity:1,className:'arrival-itinerary-stop'}).bindTooltip(esc(s.name||'Parada do itinerário')).addTo(routeLayer);
      }
      state.status=(verified.length>1?'Variantes do itinerário programado':'Itinerário programado')+' · '+v.destination;
    }
  }catch{if(current())state.status='Itinerário indisponível para este ônibus.';}
  if(!current())return;
  renderArrivals();await fleet;if(!current())return;
  renderArrivals();
  const vehicle=[...trackedVehicles.values()].find(e=>matchesArrivalVehicle(v,e.vehicle))?.vehicle;
  const focus=vehicle&&[vehicle.lat,vehicle.lon].every(Number.isFinite)?[vehicle.lat,vehicle.lon]:[stop.lat,stop.lon];
  if(focus.every(Number.isFinite)){
    map.invalidateSize({pan:false});
    const boarding=[stop.lat,stop.lon];
    if(vehicle&&boarding.every(Number.isFinite)&&map.distance(focus,boarding)<=250){
      const box=L.latLngBounds([focus,boarding]);map.fitBounds(box,{padding:[28,28],maxZoom:18,animate:false});
    }else map.setView(focus,17,{animate:false});
    state.gpsFocused=!!vehicle;
  }
  $('mapa')?.scrollIntoView({behavior:'smooth',block:'start'});
}
function vehicleDistanceToStop(v,now){
  if(!map||!selectedStop||fleetFailed)return null;
  const entry=[...trackedVehicles.values()].find(e=>String(e.vehicle.prefix)===String(v.prefix)&&String(e.vehicle.line)===String(v.code)&&Number(e.vehicle.direction)===Number(v.direction));
  if(!entry||freshness(gpsTimestamp(entry.vehicle.capturedAt,now),now,[90,180]).state!=='ok')return null;
  const p=entry.vehicle;
  const boarding=stopMembers(selectedStop).find(s=>String(s.id)===String(v.boardingStopId))||selectedStop;
  if(![p.lat,p.lon,boarding.lat,boarding.lon].every(Number.isFinite))return null;
  return map.distance([p.lat,p.lon],[boarding.lat,boarding.lon]);
}
function renderArrivals() {
  const panel=$('arrivals'), snapshot=arrivalSnapshot;
  if (!panel || !selectedStop || !snapshot || snapshot.seq!==detailSeq) return;
  const {data,referenceAt,failed}=snapshot;
  if(data.status==='NO_VERIFIED_STOP'&&!data.arrivals?.length){panel.replaceChildren();panel.hidden=true;return;}
  panel.hidden=false;
  const now=Date.now();
  let html='<div class="panel-head"><h3 class="panel-title">Próximas chegadas</h3></div>';
  if (failed) html+='<p class="arrival-warning">Sem atualização recente. Confira o horário original antes de confiar na previsão.</p>';
  else if (!['ONLINE','NO_PREDICTION'].includes(data.status)) html+=`<p class="arrival-warning">${esc(statusText[data.status] || data.status)}</p>`;
  const rows=(data.arrivals||[]).map(v=>{
    const regional=v.source==='ARTESP',scheduled=v.scheduled===true;
    const target=regional||scheduled||v.estimated?Date.parse(v.etaAt):arrivalTimestamp(v.reference??data.reference,v.time,v.referenceAt??referenceAt);
    const gps=scheduled?{state:'ok',age:null,label:'Programado'}:busSignalInfo(v.capturedAt,now,failed||!!v.stale,v.source),quality=regional||scheduled||v.estimated?gps:predictionInfo(v.referenceAt??referenceAt,v.capturedAt,failed||!!v.stale,now);
    const info=quality.state==='bad'?{...gps,state:'bad',label:quality.label}:quality.state==='warn'&&gps.state==='ok'?{...gps,state:'warn',label:quality.label}:gps;
    const display=scheduled?{kind:'countdown',minutes:Math.max(0,Math.ceil((target-now)/60000))}:arrivalDisplay(target,info,now);
    return {v,target,info,display,scheduled};
  }).filter(r=>r.display.kind!=='expired'&&(!r.scheduled||Number.isFinite(r.target)&&r.target>=now)).sort((a,b)=>{
    const rank=r=>r.display.kind==='countdown'?0:1;
    return rank(a)-rank(b)||(a.target??Infinity)-(b.target??Infinity);
  });
  if (!rows.length && !failed && ['ONLINE','NO_PREDICTION'].includes(data.status)) html+='<p class="muted" style="margin-top:8px">Nenhum veículo com previsão agora.</p>';
  if(arrivalRoute){
    const entry=[...trackedVehicles.values()].find(e=>matchesArrivalVehicle(arrivalRoute.vehicle,e.vehicle));
    const gps=entry?vehicleInfo(entry.vehicle):null;
    const position=!entry?'GPS do veículo indisponível.':gps.state==='ok'?'Veículo localizado no mapa.':'Última posição conhecida · '+ageLabel(gps.age)+'.';
    html+='<p class="arrival-route-status" role="status">'+esc(arrivalRoute.status)+' · '+esc(position)+'</p><button type="button" class="arrival-route-btn" data-clear-arrival-route>Ocultar trajeto</button>';
  }
  for (const {v,info,display,scheduled} of rows) {
    const mins=display.minutes;
    const state=display.kind==='expired'?'bad':info.state;
    const eta=display.kind==='countdown'
      ? mins===0?'<b>agora</b>':`<b>${mins}</b><small>min</small>`
      : `<b>${esc(v.time||'—')}</b><small>previsto</small>`;
    const desc=v.estimated&&v.source!=='ARTESP'?'Estimativa GPS · '+(v.estimateMethod==='GPS_MOVEMENT'?'movimento observado':'velocidade média inicial'):display.kind==='expired'?'Previsão vencida':display.kind==='stale'?'Previsão antiga':display.kind==='uncertain'?'Chegada não confirmada':info.label;
    const tip=scheduled?'Horário programado':desc+' · '+ageLabel(info.age);
    const key=arrivalKey(v),dist=vehicleDistanceToStop(v,now);
    const distLabel=dist===null?'':`<small>${dist<1000?Math.round(dist)+' m':(dist/1000).toFixed(1).replace('.',',')+' km'} do ponto em linha reta</small>`;
    const chip=stopLineColors.has(v.code)?colorChip(stopLineColors.get(v.code)):selectedLine?.code===v.code?colorChip(selectedLine):'';
    const routeActive=arrivalRoute?.key===key;
    const routeButton=!scheduled&&v.prefix==null?'':`<button type="button" class="arrival-route-btn" aria-pressed="${routeActive}" data-route-key="${esc(key)}">${scheduled?'Ver no mapa':routeActive?'Ocultar trajeto':'Ver trajeto no mapa'}</button>`;
    html+=`<div class="arrival" data-arrival-key="${esc(key)}" data-route-active="${routeActive}"><span class="eta eta-${state}${mins===0?' now':''}" title="${esc(tip)}"><span class="eta-value">${eta}</span><span class="eta-signal">${scheduled?'':signalSvg(state)}</span><span class="sr-only">${esc(tip)}</span></span><div class="arrival-main"><b>${chip}${esc(v.code)}</b> <span>${esc(v.destination)}</span><small class="arrival-confidence confidence-${state}">${scheduled?'Programado':esc(desc)+' · '+esc(ageLabel(info.age))}</small>${v.boardingStopName?`<small class="boarding-address">Embarque: ${esc(v.boardingStopName)}</small>`:''}${distLabel}${routeButton}</div></div>`;
  }
  if(panel.innerHTML!==html){
    const active=document.activeElement;
    const focused=panel.contains(active)?active.dataset.routeKey:null;
    panel.innerHTML=html;
    if(focused){const replacement=[...panel.querySelectorAll('button[data-route-key]')].find(b=>b.dataset.routeKey===focused);replacement?.focus({preventScroll:true});}
  }
}
function mergeStopArrivals(results){
 const rows=new Map();let available=false,failed=false,degraded=false,unverified=0;
 for(const {stop,data,boardingGroup} of results){
  if(!data){failed=true;continue;}
  const source=data.source||(stopProvider(stop)==='EMTU'?'ARTESP':'SPTrans');
  if(['ONLINE','NO_PREDICTION','SCHEDULE_ONLY'].includes(data.status))available=true;
  else if(data.status==='DEGRADED')degraded=true;else if(data.status==='NO_VERIFIED_STOP')unverified++;else failed=true;
  for(const v of data.arrivals||[]){
   const row={...v,source:v.source||source,boardingStopId:stop.id,...(boardingGroup!=null?{boardingGroupId:boardingGroup,boardingStopName:stop.name}:{}),reference:v.reference??data.reference,referenceAt:referenceTimestamp(v.reference??data.reference)};
   const key=JSON.stringify([row.source,row.code,row.prefix??row.etaAt,row.direction,row.boardingGroupId??null]),old=rows.get(key);
   const target=r=>r.source==='ARTESP'||r.estimated?Date.parse(r.etaAt):arrivalTimestamp(r.reference,r.time,r.referenceAt);
   if(!old||old.estimated&&!row.estimated||Boolean(old.estimated)===Boolean(row.estimated)&&(old.stale&&!row.stale||Boolean(old.stale)===Boolean(row.stale)&&Number.isFinite(target(row))&&(!Number.isFinite(target(old))||target(row)<target(old))))rows.set(key,row);
  }
 }
 return {status:available?'ONLINE':degraded?'DEGRADED':failed?'UNAVAILABLE':unverified?'NO_VERIFIED_STOP':'NO_PREDICTION',arrivals:[...rows.values()]};
}
async function fetchStopArrivals(stop,recover=false){
 const members=stopMembers(stop);
 const results=await Promise.all(members.map(async s=>{try{return {stop:s,boardingGroup:multipleBoardingGroups(stop)?boardingGroupId(stop,s.id):null,data:await api((s.official?'/official-stops/':'/stops/')+encodeURIComponent(s.id)+'/arrivals',stopProvider(s)==='EMTU'?{allLines:true}:recover?{recover:true,lat:s.lat,lon:s.lon}:{})};}catch{return {stop:s,data:null};}}));
 return mergeStopArrivals(results);
}
async function loadArrivals(stop, seq) {
 if(regionalArrivalPending===seq)return;
 regionalArrivalPending=seq;const request=++arrivalSeq;
 try{
  const a=await fetchStopArrivals(stop,true);
  if(request!==arrivalSeq||seq!==detailSeq||!$('arrivals'))return;
  const failed=a.status==='UNAVAILABLE';
  if(failed&&arrivalSnapshot?.seq===seq&&arrivalSnapshot.data.arrivals?.length)arrivalSnapshot={...arrivalSnapshot,failed:true};
  else arrivalSnapshot={seq,data:a,referenceAt:null,failed};
  if(widgetStopKey===String(stop.id)&&Date.now()-widgetSavedAt>=60000)publishWidgetSnapshot(stop,a).catch(()=>{});
 }finally{if(regionalArrivalPending===seq)regionalArrivalPending=null;}
 renderArrivals();
}

async function loadOfficial() {
  if (!map) return;
  const seq = ++officialSeq;
  officialLayer.clearLayers();
  if (arrivalRoute) return;
  if (($('only').checked&&selectedLine) || !$('official').checked || map.getZoom() < 14) return;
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
  clearRadar();clearArrivalRoute();
  const seq = ++detailSeq;
  selectedStop = { ...s, official: true };
  stopLineColors=new Map();
  arrivalSnapshot = null;
  $('detail').innerHTML = `
    <div class="panel-head stop-detail-heading"><h2 class="stop-name">${esc(s.name)}</h2><button id="closeOfficial" type="button" class="icon-btn" aria-label="Fechar ponto">×</button></div>
    ${stopActions()}
    <div id="arrivals" class="card arrivals"><p class="loading">Consultando previsão oficial…</p></div>
`;
  $('closeOfficial').onclick = () => { clearArrivalRoute(); ++detailSeq; selectedStop = null; $('detail').innerHTML = emptyDetail(); refresh(); };
  bindStopActions();
  loadArrivals(selectedStop, seq);
  $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetView() {
  clearRadar();clearArrivalRoute();
  ++routeSeq; ++searchSeq; ++detailSeq;
  selectedLine = null; selectedStop = null;lineMapSelection=null;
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
$('only').onchange = () => {loadStops();loadOfficial();};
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
setInterval(() => { if(document.visibilityState==='hidden')return;renderHealth(); renderArrivals(); trackedVehicles.forEach(updateVehicleAppearance); for(const card of nearbyCards)if(card.data){const html=nearbyArrivalHtml(card.data);if(card.detail.innerHTML!==html)card.detail.innerHTML=html;} }, 5000);

const initialQuery = new URLSearchParams(location.search).get('q');
if (location.hash === '#mapa' || initialQuery) {
  start();
  if (initialQuery) search(initialQuery.trim());
}
