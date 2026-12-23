'use strict';

const $ = id => document.getElementById(id);

let map, stopLayer, vehicleLayer, routeLayer, locationLayer, officialLayer, approachRenderer;
let officialSeq = 0, selectedLine = null, selectedStop = null;
let stopSeq = 0, vehicleSeq = 0, searchSeq = 0, detailSeq = 0, routeSeq = 0;
let moveTimer, watching = false, cameraRevision = 0;
let healthSeq = 0, healthSnapshot = null, fleetFailed = false, fleetLine = null;
const trackedVehicles = new Map();
let arrivalSeq = 0, arrivalSnapshot = null, regionalArrivalPending = null;
let stopLineColors=new Map(), arrivalRoute=null, lineMapSelection=null;
let alertPaths=[],alertStopLines=[],gpsAlertPaths=[];
function publishAlertContext(){
 const point=selectedStop&&Number.isFinite(selectedStop.lat)&&Number.isFinite(selectedStop.lon)?[selectedStop.lat,selectedStop.lon]:null;
 const lines=selectedLine?[selectedLine]:alertStopLines;
 window.BSO_ALERT_CONTEXT?.({lines,legs:selectedLine?alertPaths.map(p=>({line:selectedLine.code,source:selectedLine.source||'SPTrans',points:p.points,stops:p.stops||[],direction:p.direction,approximate:p.approximate})):[],position:point,stop:selectedStop});
}
let radar=null,radarPending=null;const stopMarkers=new Map();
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
 const edit=$('editFavorites');
 if(edit){edit.hidden=!hasRecords;if(!hasRecords&&typeof window!=='undefined')window.BSO_EDIT_FAVORITES?.(false);}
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
  if(savedLines.length){
   const title=document.createElement('h3');title.textContent='Linhas';el.append(title);
   for(const line of savedLines){
    const row=savedRow(BUS_SVG,line.code,line.destination||line.name,
     ()=>{start();if(map)chooseLine(line,true);},
     ()=>{savedLines=savedLines.filter(l=>l.id!==line.id);storeLocal('bso.lines',savedLines);renderQuickLinks();});
    el.append(row);
   }
  }
  if(recentQueries.length){
   const history=document.createElement('details');history.className='saved-history';
   const summary=document.createElement('summary');summary.textContent='Buscas recentes';history.append(summary);
   for(const q of recentQueries)history.append(savedRow('',q,'',()=>search(q),()=>removeRecentQuery(q)));
   const clear=document.createElement('button');clear.type='button';clear.className='text-btn recent-clear';clear.textContent='Limpar buscas';clear.onclick=clearRecentQueries;history.append(clear);el.append(history);
  }
 }
 const btn=$('favoriteLine');if(btn&&selectedLine){const saved=savedLines.some(l=>l.id===selectedLine.id);btn.textContent=saved?'★':'☆';btn.setAttribute('aria-label',saved?'Remover linha dos favoritos':'Favoritar linha');btn.setAttribute('aria-pressed',String(saved));}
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
 const rows=reconcileArrivalRows((data.arrivals||[]).map(v=>({...v,reference:v.reference??data.reference,referenceAt:v.referenceAt??referenceTimestamp(v.reference??data.reference,now)??referenceAt})),now).map(v=>{
  const regional=v.source==='ARTESP'||data.source==='ARTESP',scheduled=v.scheduled===true;
  const info=scheduled?{state:'scheduled',label:'Horário programado',age:null}:regional?regionalSignalInfo(v,now):busSignalInfo(v.capturedAt,now,!!v.stale,'SPTrans');
  const target=regional||v.estimated||scheduled?Date.parse(v.etaAt):arrivalTimestamp(v.reference??data.reference,v.time,v.referenceAt??referenceAt);
  const display=scheduled?{kind:'scheduled',minutes:null}:regional?regionalArrivalDisplay(v,target,info,now):arrivalDisplay(target,info,now);
  return {v,info,display,target,scheduled,regional};
 }).filter(r=>r.scheduled?Number.isFinite(r.target)&&r.target>=now:r.display.kind!=='expired'&&(!r.regional||r.display.kind==='countdown')).sort((a,b)=>(!!a.scheduled)-(!!b.scheduled)||a.target-b.target);
 if(!rows.length&&data.status==='NO_VERIFIED_STOP')return '';
 if(!rows.length)return data.updating?'Atualizando GPS…':'Sem previsão GPS para este ponto.';
 return rows.map(({v,info,display,scheduled,target,regional})=>'<div class="nearby-eta"><strong>'+esc(v.code)+'</strong><span>'+esc(v.destination)+'</span><b class="confidence-'+esc(info.state)+'" title="'+esc(scheduled?'Horário programado · sem GPS confirmado':info.label+' · '+ageLabel(info.age))+'">'+(scheduled?esc(time(target)):signalSvg(info.state)+' '+(display.minutes===null?'—':display.minutes===0?'agora':display.minutes+' min'))+'</b>'+(scheduled?'<small>Programado · sem GPS</small>':regional?'<small>'+esc(info.label)+'</small>':'')+'</div>').join('');
}
async function refreshNearbyArrivals(){
 if(nearbyBusy||!nearbyCards.length||$('nearbyStops').hidden||document.visibilityState==='hidden'||($('explore').dataset.pane&&$('explore').dataset.pane!=='arrivals'))return;
 const seq=nearbySeq,cards=nearbyCards.slice(),lineId=selectedLine?.id;nearbyBusy=true;
 try{await Promise.all(cards.map(async card=>{let data;try{card.s=await resolveStopGroup(card.s);data=await fetchStopArrivals(card.s);}catch{data={status:'UNAVAILABLE',arrivals:[]};}if(seq===nearbySeq){card.data=data;card.detail.innerHTML=nearbyArrivalHtml(data);}}));}
 finally{nearbyBusy=false;if(seq!==nearbySeq)refreshNearbyArrivals();}
}
const FAVORITE_KEY = 'busqueseuonibus.favoriteStops.v1';
let favoriteStops = [];
try { const saved = JSON.parse(localStorage.getItem(FAVORITE_KEY) || '[]'); if (Array.isArray(saved)) favoriteStops = saved.filter(s => s && typeof s.id === 'string' && typeof s.name === 'string' && Number.isFinite(s.lat) && Number.isFinite(s.lon)).slice(0,30).map(s=>{const {members,boardingGroups,...anchor}=s;return anchor;}); } catch {}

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
  const {status, timestamp, checkedAt,reason} = healthSnapshot;
  const now = Date.now();
  const info = freshness(timestamp, now, [90, 180]);
  const check = freshness(checkedAt, now, [60, 180]);
  let state, label;
  if (status !== 'ONLINE') {
    state = status === 'TOKEN_MISSING' ? 'warn' : 'bad';
    label = reason==='ACCESS_BLOCKED'?'SPTrans · acesso bloqueado':statusText[status] || status;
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
    healthSnapshot = {status:data.olhoVivo, timestamp:timestamps.length ? Math.min(...timestamps) : null, checkedAt:now,reason:data.reason};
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
  el.hidden = !message;
}

function emptyDetail() { return ''; }

function clearStopDetail(){
  ++detailSeq;selectedStop=null;arrivalSnapshot=null;alertStopLines=[];
  $('detail').replaceChildren();
}

const STOP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9V4h18v5M4 4l-1 5v11M21 9v11M3 20h18M7 17v-4h10v4M7 17h10M8 17v3M16 17v3"/><circle cx="12" cy="9" r="1.5" fill="currentColor" stroke="none"/></svg>';
const BUS_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 2h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-1v2a1 1 0 0 1-2 0v-2H9v2a1 1 0 0 1-2 0v-2H6a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Zm0 3v5h12V5H6Zm1.5 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"/></svg>';

// Group physical stops without changing source IDs or coordinates.
function stopProvider(stop) {
 const source=String(stop.source||String(stop.id).split(':')[0]).toLowerCase();
 return source==='artesp'||source==='emtu'?'EMTU':source==='sptrans'||(!stop.source&&!String(stop.id).includes(':'))?'SPTrans':stop.source||source;
}
function stopAddressKey(stop){
 return repairTransitText(stop.name).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).map(w=>({avenida:'av',rua:'r',alameda:'al',praca:'pca',travessa:'tv',rodovia:'rod',estrada:'est',doutor:'dr',professor:'prof',padre:'pe',presidente:'pres',engenheiro:'eng',vereador:'ver',deputado:'dep'}[w]||w)).join(' ');
}
function stopMembers(stop){return stop?.members?.length?stop.members:stop?[stop]:[];}
function sameStop(a,b){return stopMembers(a).some(s=>stopMembers(b).some(t=>String(s.id)===String(t.id)));}
function hasRegionalStop(stop){return stopMembers(stop).some(s=>stopProvider(s)==='EMTU');}
// Match the physical boarding location, not the provider's stop ID.
// Different street numbers or explicit opposite directions must never merge.
function stopAddressParts(s){
 const text=stopAddressKey(s),description=stopAddressKey({name:s.description||''});
 const parse=value=>{
  // Remove postal and locality suffixes before extracting the house number.
  const base=String(value||'').replace(/\b\d{5}-?\d{3}\b.*/,'').split(/\s+[-–—]\s+|,\s*(?!\s*(?:n[º°.]?\s*)?\d)/i)[0];
  const street=stopAddressKey({name:base}).match(/\b(?:av|r|al|pca|tv|rod|est) .+/)?.[0];
  if(!street)return null;
  const name=street.split(/ (?:sentido|direcao|plataforma|oposto|oposta|lado|ref|em frente|c b|b c)\b/)[0];
  const n=name.match(/ (?:n |numero )?(\d+[a-z]?)$/);
  return {street:n?name.slice(0,n.index):name,number:n?.[1]||''};
 };
 const a=parse(s.name)||(!/^ref\b/.test(description)&&parse(s.description));
 const hints=text+' '+description;
 const direction=hints.match(/\b(?:sentido|direcao)\s+(ida|volta|centro|bairro|norte|sul|leste|oeste)\b/)?.[1]||
  (/\bc b\b/.test(hints)?'bairro':/\bb c\b/.test(hints)?'centro':'');
 const platform=hints.match(/\b(?:plataforma|baia|parada) ([a-z]|\d+)\b/)?.[1]||'';
 return {text,street:a?.street||'',number:a?.number||'',direction,platform,opposite:/\bopost[oa]\b/.test(hints)};
}
// GTFS direction_id is local to a route; compare actual travel bearings instead.
function stopTravelAlignment(a,b){
 const x=Array.isArray(a.headings)?a.headings.filter(n=>Number.isFinite(n)&&n>=0&&n<360):[],y=Array.isArray(b.headings)?b.headings.filter(n=>Number.isFinite(n)&&n>=0&&n<360):[];
 if(!x.length&&!y.length)return null;
 const angle=(p,q)=>Math.abs(((p-q+540)%360)-180);
 if(x.some(p=>y.some(q=>angle(p,q)>45)))return false;
 // Even parallel traffic may occupy different lanes/platforms. Limit cross-track separation.
 const rad=Math.PI/180,dy=(b.lat-a.lat)*111195,dx=(b.lon-a.lon)*111195*Math.cos((a.lat+b.lat)*rad/2);
 if(![...x,...y].every(h=>Math.abs(dx*Math.cos(h*rad)-dy*Math.sin(h*rad))<=5))return false;
 return x.length&&y.length?true:null;
}
function stopPairDistance(a,b,distance){
 const d=distance([a.lat,a.lon],[b.lat,b.lon]);
 if(!Number.isFinite(d)||d>25)return Infinity;
 const x=stopAddressParts(a),y=stopAddressParts(b);
 if(x.opposite!==y.opposite||x.platform&&y.platform&&x.platform!==y.platform)return Infinity;
 const cross=stopProvider(a)!==stopProvider(b)&&[stopProvider(a),stopProvider(b)].every(p=>p==='SPTrans'||p==='EMTU');
 if(x.direction&&y.direction&&x.direction!==y.direction)return Infinity;
 if(x.street&&y.street&&x.street!==y.street)return Infinity;
 if(x.number&&y.number&&x.number!==y.number)return Infinity;
 const exact=!!x.text&&x.text===y.text,street=!!x.street&&x.street===y.street,number=street&&!!x.number&&x.number===y.number;
 if(!number){
  const an=x.text.match(/\d+/g)||[],bn=y.text.match(/\d+/g)||[];
  if(an.length&&bn.length&&an.join(',')!==bn.join(','))return Infinity;
 }
 const aligned=stopTravelAlignment(a,b);
 if(aligned===false)return Infinity;
 // Never collapse different physical locations simply because their pins overlap.
 // Only a verified street and number can relax the distance for a second network.
 if(cross&&number&&d<=(aligned?25:8))return d;
 if(aligned===null)return (exact||number)&&d<=2?d:Infinity;
 if(number&&d<=20)return d;
 if(exact&&d<=12)return d;
 if(cross&&street&&d<=12)return d;
 if(cross&&d<=6)return d;
 if(!cross&&street&&d<=5)return d;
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
// One marker per verified physical group, never a radius-only visual cluster.
function visualStopGroups(stops,distance){return unifiedStops(stops,distance);}
function mapStopMarkers(stops,distance){return visualStopGroups(stops,distance).map(stop=>({stop,position:[stop.lat,stop.lon]}));}
async function resolveStopGroup(stop){
 const anchor=stopMembers(stop).find(s=>String(s.id)===String(stop.id))||stop;
 const {members,boardingGroups,...seed}=anchor;
 const lat=seed.lat,lon=seed.lon;if(!map||!Number.isFinite(lat)||!Number.isFinite(lon)||seed.official)return seed;
 let nearby=[];try{nearby=await api('/stops',{south:lat-.00045,north:lat+.00045,west:lon-.0005,east:lon+.0005});}catch{}
 // Re-evaluate old saved groups; do not resurrect the former 25 m radius cluster.
 return unifiedStops([seed,...nearby],(a,b)=>map.distance(a,b)).find(s=>stopMembers(s).some(m=>String(m.id)===String(seed.id)))||seed;
}
const STOP_PIN_SVG='<svg viewBox="0 0 28 34" aria-hidden="true"><path d="M14 22v9m-4 0h8" fill="none" stroke="white" stroke-width="5" stroke-linecap="round"/><path d="M14 22v9m-4 0h8" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2.5"/><rect x="1" y="1" width="26" height="25" rx="8" fill="currentColor" stroke="white" stroke-width="2"/><path fill="white" d="M10 5.5h8q3 0 3 3v8q0 2-1.5 2.5v2h-3v-2h-5v2h-3v-2Q7 18.5 7 16.5v-8q0-3 3-3Z"/><g fill="currentColor"><rect x="9" y="8" width="10" height="5" rx="1"/><circle cx="10.5" cy="16" r="1.15"/><circle cx="17.5" cy="16" r="1.15"/></g></svg>';
const stopIcon = selected => {
 const size=selected?34:27,height=Math.round(size*34/28);
 return L.divIcon({className:'stop-marker'+(selected?' is-selected':''),html:STOP_PIN_SVG,iconSize:[size,height],iconAnchor:[size/2,height-2],tooltipAnchor:[0,-height+2]});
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
  if(window.BSO_MOBILE){window.BSO_ALERT_MAP={map,leaflet:L};window.BSO_ALERT_ATTACH?.(map,L);}

  map.on('dragstart zoomstart', () => { ++cameraRevision; });
  map.on('moveend', () => { clearTimeout(moveTimer); moveTimer = setTimeout(refresh, 180); });
  if (innerWidth <= 640) document.querySelector('.legend')?.removeAttribute('open');

  refresh();

  if (!watching) {
    watching = true;
    setInterval(() => {
      if(document.visibilityState==='hidden')return;
      if(!radar&&(arrivalRoute?.vehicle.source||selectedLine?.source)!=='ARTESP')loadVehicles();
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
    notice(stops.length === 3000 ? 'Aproxime para ver todos os pontos.' : '');
    const seenPins=new Set();
    for (const {stop,position} of pins) {
      const title=repairTransitText(compactStopName(stop)),selected=sameStop(stop,selectedStop);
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
function vehicleIcon(v={},offset=[0,0]) {
  const approach=arrivalRoute?(matchesArrivalVehicle(arrivalRoute.vehicle,v)?'selected':'following'):'';
  return L.divIcon({
    className: 'vehicle-marker'+(approach?' approach-'+approach:'')+(vehicleInfo(v).state!=='ok'?' approach-stale':''),
    html: '<span class="vehicle-glyph" style="--line-color:'+lineColor(radar?stopLineColors.get(v.line):arrivalRoute?.line||selectedLine)+'">'+BUS_SVG+'</span>'+(Number.isFinite(v.heading)?'<span class="vehicle-heading" style="transform:rotate('+Number(v.heading.toFixed(0))+'deg)" aria-hidden="true">▲</span>':''),
    iconSize: [32, 32],
    iconAnchor: [16-offset[0],16-offset[1]],
    tooltipAnchor: offset,popupAnchor: offset
  });
}
function vehicleInfo(v) {
  const info = busSignalInfo(v.capturedAt,Date.now(),false,v.source);
  if (v.lastKnown || (fleetFailed && info.state === 'ok')) return {...info,state:info.state==='ok'?'warn':info.state,label:'Última posição conhecida'};
  return info;
}
function vehiclePopup(v, info) {
  return `<div class="popup"><b>${esc(v.line)}</b><span>${esc(v.destination)}</span>${v.accessible===true?'<small>♿ Veículo acessível</small>':''}${v.possibleDeviation?'<small class="gps-warning">Possível desvio</small>':''}<span class="gps-label">${esc(info.label)} · ${esc(ageLabel(info.age))}</span></div>`;
}
function groupedVehiclePopup(entry){
  const html=vehiclePopup(entry.vehicle,vehicleInfo(entry.vehicle));
  if(!entry.coincident)return html;
  return html.replace('</div>','<small>Veículo '+esc(entry.vehicle.prefix)+' · GPS na mesma posição de outro ônibus</small></div>');
}
function syncVehiclePositions(){
  if(!vehicleLayer)return;
  const groups=vehiclePositionGroups([...trackedVehicles.values()].map(e=>e.vehicle));
  for(const group of groups){
    const entries=group.map(v=>trackedVehicles.get(vehicleIdentity(v))).filter(Boolean);
    entries.sort((a,b)=>vehicleIdentity(a.vehicle).localeCompare(vehicleIdentity(b.vehicle)));
    for(let i=0;i<entries.length;i++){
      const entry=entries[i],offset=vehicleDisplayOffset(i,entries.length);
      entry.coincident=entries.length>1;
      if(!vehicleLayer.hasLayer(entry.marker))entry.marker.addTo(vehicleLayer);
      if(!entry.displayOffset||entry.displayOffset[0]!==offset[0]||entry.displayOffset[1]!==offset[1]){
        entry.displayOffset=offset;entry.marker.setIcon(vehicleIcon(entry.vehicle,offset));
      }
      const label=entry.coincident?String(entry.vehicle.prefix)+(entry.approachTip?' · '+entry.approachTip:''):entry.approachTip||null;
      if(entry.positionLabel!==label){entry.marker.unbindTooltip();if(label)entry.marker.bindTooltip(esc(label),{permanent:true,direction:'top',offset:[0,-18],className:'approach-distance-tip',opacity:1});entry.positionLabel=label;}
      if(entry.marker.isPopupOpen())entry.marker.setPopupContent(groupedVehiclePopup(entry));
    }
  }
}
function updateVehicleAppearance(entry) {
  const info = vehicleInfo(entry.vehicle);
  if(entry.vehicle.source==='ARTESP')entry.marker.setOpacity(entry.vehicle.lastKnown||fleetFailed?0.55:1);
  const heading=Number.isFinite(entry.vehicle.heading)?Math.round(entry.vehicle.heading):null;const appearance=JSON.stringify([heading,info.state,arrivalRoute?.key]);if(entry.appearance!==appearance){entry.appearance=appearance;entry.marker.setIcon(vehicleIcon(entry.vehicle,entry.displayOffset));}
  if (entry.marker.isPopupOpen()) entry.marker.setPopupContent(groupedVehiclePopup(entry));
}
// Animate only between two received GPS samples. Never extrapolate a position.
function moveArrivalMarker(entry,v){
  const marker=entry.marker,old=marker.getLatLng(),next=L.latLng(v.lat,v.lon);
  if(entry.motionFrame){cancelAnimationFrame(entry.motionFrame);entry.motionFrame=null;}
  if(!arrivalRoute||!map.hasLayer(marker)||fleetFailed||vehicleInfo(v).state!=='ok'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||document.visibilityState==='hidden'||map.distance(old,next)>500||map.distance(old,next)<2){
    marker.setLatLng(next);return;
  }
  const start=performance.now(),duration=600;
  function frame(now){
    if(!map.hasLayer(marker))return;
    const t=Math.max(0,Math.min(1,(now-start)/duration)),ease=t*t*(3-2*t);
    marker.setLatLng([old.lat+(next.lat-old.lat)*ease,old.lng+(next.lng-old.lng)*ease]);
    entry.motionFrame=t<1?requestAnimationFrame(frame):null;
  }
  entry.motionFrame=requestAnimationFrame(frame);
}
function clearVehicles() {
  for(const entry of trackedVehicles.values())if(entry.motionFrame)cancelAnimationFrame(entry.motionFrame);
  vehicleLayer?.clearLayers();
  trackedVehicles.clear();
  if(arrivalRoute){arrivalRoute.approaches=[];arrivalRoute.pulse?.remove();arrivalRoute.pulse=null;}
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
    const regionalTarget=target?.source==='ARTESP'&&target.boardingStopId&&target.catalogLineId;
    const prediction=regionalTarget?await api('/stops/'+encodeURIComponent(target.boardingStopId)+'/arrivals',{lineId:target.catalogLineId}):null;
    const data=regionalTarget?{status:prediction.status==='DEGRADED'?'DEGRADED':'ONLINE',vehicles:prediction.vehicles||[]}:await (target?api('/vehicles',{line,...(target.source==='ARTESP'?{lineId:target.catalogLineId||arrivalRoute?.line?.id}:{})}):api('/vehicles', { ...(selectedLine?.source==='ARTESP'?{lineId:selectedLine.id}:bounds()), line }));
    if (seq !== vehicleSeq) return;
    const fleetStatus=$('regionalFleetStatus');
    if(fleetStatus && !target){
      const count=data.vehicles?.length||0;
      fleetStatus.textContent=data.status==='DEGRADED'&&count?'Posições desatualizadas.'
        :data.status==='ONLINE'?(count?'':'Sem posição recente.')
        :data.reason==='NETWORK'?'Sem conexão com o GPS.':'GPS indisponível.';
      if(data.reason==='ACCESS_BLOCKED')fleetStatus.textContent='SPTrans · acesso ao GPS bloqueado temporariamente.';
      if(selectedLine?.source==='ARTESP'&&['HTTP_401','HTTP_403'].includes(data.reason)){
        fleetStatus.textContent='GPS indisponível. ';
        const officialLink=document.createElement('a');
        officialLink.href='https://ccm.artesp.sp.gov.br/onibus/ao-vivo/';
        officialLink.target='_blank';officialLink.rel='noopener noreferrer';
        officialLink.textContent='Ver na ARTESP';
        fleetStatus.append(officialLink);
      }
    }
    if (!['ONLINE','DEGRADED'].includes(data.status)) {
      fleetFailed = true;
      trackedVehicles.forEach((entry,key)=>{if(entry.vehicle.source==='ARTESP'&&Date.now()-Date.parse(entry.vehicle.capturedAt)>900000){vehicleLayer.removeLayer(entry.marker);trackedVehicles.delete(key);}else updateVehicleAppearance(entry);});
      updateApproachMap();syncVehiclePositions();renderArrivals();return;
    }
    fleetFailed = data.status==='DEGRADED';
    const seen = new Set(),approaches=[];
    for (const v of uniqueVehicles(data.vehicles)) {
      const approach=target?approachingVehicle(target,v,arrivalRoute?.approachPaths):null;
      if(target&&!matchesArrivalVehicle(target,v)&&!approach)continue;
      if(approach)approaches.push({...approach,vehicle:v});
      // A line view shows the whole fleet, regardless of GPS destination labels.
      if(!target&&!vehicleMatchesSelectedLine(v,selectedLine))continue;
      if(!Number.isFinite(v.lat)||!Number.isFinite(v.lon))continue;
      const key = vehicleIdentity(v);
      seen.add(key);
      let entry = trackedVehicles.get(key);
      if (!entry) {
        const info = vehicleInfo(v);
        const marker = L.marker([v.lat, v.lon], {icon:vehicleIcon(v),zIndexOffset:500})
          .bindPopup(() => {const current=trackedVehicles.get(key);return current?groupedVehiclePopup(current):vehiclePopup(v,vehicleInfo(v));},{autoPan:false,keepInView:false}).addTo(vehicleLayer);
        entry = {marker,vehicle:v};
        trackedVehicles.set(key,entry);
        updateVehicleAppearance(entry);
      } else {
        entry.vehicle = v;
        moveArrivalMarker(entry,v);
        updateVehicleAppearance(entry);
      }
    }
    for (const [key,entry] of trackedVehicles) {
      if (!seen.has(key)) { if(entry.motionFrame)cancelAnimationFrame(entry.motionFrame);vehicleLayer.removeLayer(entry.marker); trackedVehicles.delete(key); }
    }
    if(arrivalRoute&&target===arrivalRoute.vehicle){
      arrivalRoute.approaches=approaches.sort((a,b)=>a.distance-b.distance);
      updateApproachMap();renderArrivals();
    }
    syncVehiclePositions();
    if(!target&&selectedLine&&gpsAlertPaths.length&&data.status==='ONLINE')window.BSO_ALERT_GPS?.(selectedLine,gpsAlertPaths,[...trackedVehicles.values()].map(e=>e.vehicle));
  } catch (e) {
    if (seq === vehicleSeq) {
      const fleetStatus=$('regionalFleetStatus');if(fleetStatus)fleetStatus.textContent='GPS indisponível.';
      fleetFailed = true;
      trackedVehicles.forEach(updateVehicleAppearance);
      updateApproachMap();renderArrivals();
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
  clearStopDetail();
  ++routeSeq;++vehicleSeq;selectedLine=null;lineMapSelection=null;alertPaths=[];alertStopLines=[];publishAlertContext();routeLayer.clearLayers();clearVehicles();fleetLine=null;
  $('mapQuery').value = query;
  rememberQuery(query);
  $('results').innerHTML = '<p class="loading">Buscando linhas…</p>';
  try {
    const lines = await api('/lines', { query });
    if (seq !== searchSeq) return;

    if (!lines.length && /^\d{4,6}$/.test(query)) {
      $('results').innerHTML = '<p class="loading">Buscando veículo…</p>';
      const f = await api('/vehicles', { prefix: query });
      if (seq !== searchSeq) return;
      $('results').replaceChildren();
      for (const v of uniqueVehicles(f.vehicles)) {
        addResult(`Veículo ${v.prefix}`, v.line + ' · ' + (v.destination || 'em operação'), () => {
          openVehicleLine(v);
        });
      }
      if (!uniqueVehicles(f.vehicles).length && f.status==='ONLINE') $('results').insertAdjacentHTML('beforeend','<p class="muted">Veículo não encontrado.</p>');
      if (f.status !== 'ONLINE') $('results').append(Object.assign(document.createElement('p'), { className: 'muted', textContent: statusText[f.status] || f.status }));
      return;
    }

    $('results').replaceChildren();
    if (!lines.length) {
      $('results').innerHTML='<p class="muted">Linha não encontrada.</p>';
      return;
    }
    for (const l of lines) addResult(l.code, l.name, () => chooseLine(l,true), l);
    if (lines.length === 1 && (/^\d{4}-\d{2}$/.test(query.trim()) || (lines[0].source==='ARTESP'&&String(lines[0].code).toUpperCase()===query.trim().toUpperCase()))) chooseLine(lines[0], true);
  } catch (e) {
    if (seq === searchSeq) $('results').innerHTML = '<p class="muted">Não foi possível buscar agora. Tente novamente.</p>';
  }
}

async function openVehicleLine(v){
  const search=searchSeq,seq=++routeSeq;
  try{
    const lines=await api('/lines',{query:v.line});
    if(search!==searchSeq||seq!==routeSeq)return;
    const line=catalogVehicleLine(lines,v);
    if(!line){notice('Não foi possível identificar unicamente o itinerário deste veículo. Busque pelo código da linha.','warn');return;}
    await chooseLine(line,true);
  }catch{if(search===searchSeq&&seq===routeSeq)notice('Não foi possível consultar a linha deste veículo.','warn');}
}
async function chooseLine(line, fit = false, focusStop = null) {
  clearRadar();clearArrivalRoute();
  const seq = ++routeSeq, cameraAtStart=cameraRevision;
  selectedLine = line;alertPaths=[];gpsAlertPaths=[];alertStopLines=[];
  const focus=focusStop&&Number.isFinite(focusStop.lat)&&Number.isFinite(focusStop.lon);
  if(focus)fit=false;else if(line.source==='ARTESP')fit=true;
  lineMapSelection=focus?{line,paths:null}:null;
  if(focus){$('only').checked=true;$('official').checked=false;++stopSeq;++officialSeq;stopLayer.clearLayers();officialLayer.clearLayers();}
  if(nearbyPosition&&!$('nearbyStops').hidden)showNearby(nearbyPosition,nearbyAddress);
  if(!focus)clearStopDetail();
  $('results').innerHTML = `
    <div class="selected-line">
      <div class="line-summary"><span class="line-code">${colorChip(line)}${esc(line.code)}</span><h2>${esc(line.destination||line.name)}</h2></div>
      <div class="line-tools">
        <button id="fitRoute" type="button" class="icon-btn" aria-label="Ver itinerário no mapa" title="Ver itinerário no mapa" disabled><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/></svg></button>
        <button id="favoriteLine" type="button" class="icon-btn" aria-label="Favoritar linha" aria-pressed="false">☆</button>
        <button id="clearLine" type="button" class="icon-btn" aria-label="Fechar linha">×</button>
      </div>
    </div>
    <p id="regionalFleetStatus" class="muted" role="status"></p>
    <div id="bso-line-alerts" class="bso-alert-inline" hidden></div>
`;
  $('clearLine').onclick = resetView;
  $('favoriteLine').onclick=()=>{const current=selectedLine;if(!current)return;if(savedLines.some(l=>l.id===current.id))savedLines=savedLines.filter(l=>l.id!==current.id);else {if(savedLines.length>=30){notice('Limite de 30 linhas favoritas.','warn');return;}savedLines.push(current);}storeLocal('bso.lines',savedLines);renderQuickLinks();};
  renderQuickLinks();publishAlertContext();
  routeLayer.clearLayers();
  if(focus){
    $('fleet').checked=true;
    map.invalidateSize({pan:false});
    map.setView([focusStop.lat,focusStop.lon],17,{animate:false});
    $('mapa')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  refresh();
  try {
    const paths = await api('/lines/' + encodeURIComponent(line.id) + '/route',{withStops:true});
    if (seq !== routeSeq) return;
    const valid=validLinePaths(paths),specific=focus?selectedDirectionPaths(valid,line,focusStop):valid;
    const displayed=specific.length?specific:valid;
    alertPaths=displayed;gpsAlertPaths=valid;publishAlertContext();
    if(focus&&!specific.length&&valid.length)$('results').insertAdjacentHTML('beforeend','<p class="muted">Sentido não confirmado neste ponto.</p>');
    if(!displayed.length)$('results').insertAdjacentHTML('beforeend','<p class="muted">Traçado indisponível para esta linha.</p>');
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
    const box = L.featureGroup(routeLayer.getLayers()).getBounds();
    $('fitRoute').disabled=!box.isValid();
    $('fitRoute').onclick = () => { if (box.isValid()) {map.invalidateSize({pan:false});map.fitBounds(box, { padding: [24, 24] });$('mapa')?.scrollIntoView({behavior:'smooth',block:'start'});} };
    if (fit && box.isValid() && cameraRevision===cameraAtStart) map.fitBounds(box, { padding: [24, 24] });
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

function savedRow(symbol,title,subtitle,open,remove){
 const row=document.createElement('div');row.className='saved-row';
 const button=document.createElement('button');button.type='button';button.className='favorite-link';button.onclick=open;
 if(symbol){const mark=document.createElement('span');mark.className='saved-symbol';mark.innerHTML=symbol;button.append(mark);}
 const name=document.createElement('span');name.className='saved-name';name.textContent=title;
 if(subtitle){const sub=document.createElement('small');sub.textContent=subtitle;name.append(sub);}
 button.append(name);
 const del=document.createElement('button');del.type='button';del.className='icon-btn saved-remove';del.textContent='×';
 del.setAttribute('aria-label','Remover '+title+(subtitle?' '+subtitle:''));del.onclick=remove;
 row.append(button,del);return row;
}
function compactStopName(stop){
 return String(stop.name||stop.id).replace(/(,\s*\d+[a-z]?)\s+[-–—]\s+.*$/i,'$1');
}
function savedStops(stops){
 const distance=(a,b)=>Math.hypot(a[0]-b[0],(a[1]-b[1])*Math.cos((a[0]+b[0])*Math.PI/360))*111195;
 const groups=visualStopGroups(stops.filter(s=>!s.official).map(s=>{const {members,...anchor}=s;return anchor;}),distance);
 const first=g=>stops.findIndex(s=>s.official||g.official?favoriteKey(s)===favoriteKey(g):sameStop(s,g));
 return groups.concat(stops.filter(s=>s.official)).sort((a,b)=>first(a)-first(b));
}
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
    heading.textContent = 'Pontos';
    area.append(heading);
    for (const stop of savedStops(favoriteStops)) {
      const row=savedRow(STOP_PIN_SVG,compactStopName(stop),'',()=>{
        start(); if (!map) return;
        map.setView([stop.lat,stop.lon],16);
        if (stop.official) { $('official').checked=true; loadOfficial(); showOfficial(stop); }
        else showStop(stop);
      },()=>toggleFavoriteStop(stop));
      row.firstChild.setAttribute('aria-label','Abrir '+stop.name);
      area.append(row);
    }
  }
  const button=$('favoriteStop');
  if (button && selectedStop) {
    const saved=isFavorite(selectedStop);
    button.textContent=saved?'★':'☆';
    button.setAttribute('aria-label',saved?'Remover dos favoritos':'Favoritar ponto');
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
    if(e.target.closest('[data-clear-arrival-route]')){clearArrivalRoute();activateStopRadar(selectedStop);renderArrivals();refresh();return;}
    const row=e.target.closest('[data-arrival-key]');
    const v=row&&reconcileArrivalRows(arrivalSnapshot.data.arrivals).find(v=>arrivalKey(v)===row.dataset.arrivalKey);
    if(v)showArrivalRoute(v);
  };
  $('favoriteStop').onclick=()=>{if(selectedStop)toggleFavoriteStop(selectedStop);};
  renderFavorites();
}
function clearRadar(){
 if(!radar)return;radar=null;++vehicleSeq;clearVehicles();fleetLine=null;
 const status=$('radarGpsStatus');if(status){status.hidden=true;status.textContent='';}
}
function radarNotice(data){
 const el=$('radarGpsStatus');if(!el)return;
 let message='';
 if(data.status==='UNAVAILABLE')message=data.reason==='ACCESS_BLOCKED'?'GPS da SPTrans temporariamente bloqueado. Tentaremos novamente.':'GPS temporariamente indisponível. Tentaremos novamente.';
 else if(data.status==='DEGRADED')message='GPS sem atualização recente · última posição conhecida.';
 else if(data.partial)message='GPS parcial · algumas linhas podem estar indisponíveis.';
 else if(!data.vehicles?.length)message='Nenhum ônibus com GPS recente neste momento.';
 if(el.textContent!==message)el.textContent=message;
 el.hidden=!message;
}
function retainRecentRadar(){
 fleetFailed=true;
 for(const [key,entry] of trackedVehicles){
  const at=Date.parse(entry.vehicle.capturedAt),age=Date.now()-at;
  if(!Number.isFinite(age)||age>180000||age< -15000){vehicleLayer.removeLayer(entry.marker);trackedVehicles.delete(key);}
  else{entry.vehicle={...entry.vehicle,lastKnown:true};updateVehicleAppearance(entry);}
 }
 syncVehiclePositions();
}
async function loadRadar(){
 const state=radar;if(!state||radarPending===state||document.visibilityState==='hidden'||($('explore').dataset.pane&&$('explore').dataset.pane!=='arrivals'))return;
 radarPending=state;
 try{
  const data=await window.BSO_MOBILE.stopFleet(stopMembers(state.stop).map(s=>s.id));
  if(radar!==state||!$('fleet').checked)return;
  radarNotice(data);
  if(data.status==='UNAVAILABLE'){retainRecentRadar();return;}
  const seen=new Set();fleetFailed=data.status==='DEGRADED';
  for(const v of uniqueVehicles(data.vehicles)){
   if(!Number.isFinite(v.lat)||!Number.isFinite(v.lon))continue;
   const key=vehicleIdentity(v);seen.add(key);
   let entry=trackedVehicles.get(key);
   if(!entry){const marker=L.marker([v.lat,v.lon],{icon:vehicleIcon(v),zIndexOffset:500}).bindPopup(()=>{const current=trackedVehicles.get(key);return current?groupedVehiclePopup(current):vehiclePopup(v,vehicleInfo(v));},{autoPan:false,keepInView:false}).addTo(vehicleLayer);entry={marker,vehicle:v};trackedVehicles.set(key,entry);}
   else{entry.vehicle=v;entry.marker.setLatLng([v.lat,v.lon]);}
   updateVehicleAppearance(entry);
  }
  for(const [key,entry] of trackedVehicles)if(!seen.has(key)){vehicleLayer.removeLayer(entry.marker);trackedVehicles.delete(key);}
  syncVehiclePositions();
 }catch{if(radar===state){radarNotice({status:'UNAVAILABLE'});retainRecentRadar();}}
 finally{if(radarPending===state)radarPending=null;}
}
function activateStopRadar(stop){
 if(!stop||stop.official||!window.BSO_MOBILE?.stopFleet||!map)return;
 clearRadar();clearArrivalRoute();++routeSeq;++vehicleSeq;++searchSeq;
 selectedLine=null;lineMapSelection=null;routeLayer.clearLayers();clearVehicles();fleetLine=null;fleetFailed=false;
 $('results').replaceChildren();$('only').checked=false;$('fleet').checked=true;
 radar={stop};loadRadar();
}
const stopActions = () => '<button id="favoriteStop" type="button" class="icon-btn" aria-label="Favoritar ponto" aria-pressed="false">☆</button>';

async function showStop(id) {
  clearRadar();clearArrivalRoute();
  const seq = ++detailSeq;
  selectedStop = null;alertStopLines=[];publishAlertContext();
  $('detail').innerHTML = '<p class="loading">Carregando ponto…</p>';
  try {
    const seed=typeof id==='object'?id:(await api('/stops/'+encodeURIComponent(id))).stop;
    const grouped=await resolveStopGroup(seed);
    const details=await Promise.allSettled(stopMembers(grouped).map(s=>api('/stops/'+encodeURIComponent(s.id))));
    const valid=details.filter(r=>r.status==='fulfilled').map(r=>r.value);if(!valid.length)throw Error('Ponto indisponível');
    const lines=new Map();for(const detail of valid)for(const l of detail.lines||[]){const key=JSON.stringify([l.id,l.direction,l.destination,null]);if(!lines.has(key))lines.set(key,{...l,boardingStop:detail.stop});}
    const d={stop:grouped,lines:[...lines.values()]};
    if (seq !== detailSeq) return;
    selectedStop = d.stop;alertStopLines=d.lines;
    arrivalSnapshot = null;
    stopLineColors=new Map(d.lines.map(l=>[l.code,l]));

    $('detail').innerHTML = `
      <div class="panel-head stop-detail-heading"><h2 class="stop-name">${esc(compactStopName(d.stop))}</h2>${stopActions()}<button id="closeStop" type="button" class="icon-btn" aria-label="Fechar ponto">×</button></div>

      <p id="radarGpsStatus" class="radar-gps-status muted" role="status" hidden></p>
      <div id="arrivals" class="card arrivals"><p class="loading">Consultando previsão oficial…</p></div>
      <details class="stop-lines"${d.lines.length?'':' hidden'}><summary>Linhas deste ponto</summary><div id="stopLines"></div></details>`;

    $('closeStop').onclick = () => { clearRadar();clearArrivalRoute(); ++detailSeq; selectedStop = null; alertStopLines=[];publishAlertContext();$('detail').innerHTML = emptyDetail(); refresh(); };
    for (const l of d.lines) {
      const row = document.createElement('button');
      row.type='button';row.className='stop-line';
      row.innerHTML=`<b>${colorChip(l)}${esc(l.code)}</b><span>${esc(l.destination)}</span>`;
      if(l.headwayMinutes!=null||l.nextScheduled){
        const note=document.createElement('small');
        note.textContent=l.headwayMinutes==null?'Partida prevista às '+time(l.nextScheduled):`A cada ${l.headwayMinutes} min · ${time(l.windowStart)}–${time(l.windowEnd)}`;
        row.append(note);
      }
      row.onclick=()=>chooseLine(l,false,l.boardingStop||d.stop);
      $('stopLines').append(row);
    }

    bindStopActions();
    activateStopRadar(d.stop);
    publishAlertContext();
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
function regionalSignalInfo(v,now=Date.now(),failed=false){
 const info=busSignalInfo(v.capturedAt,now,failed||!!v.stale||!!v.held,'ARTESP');
 if(info.state==='bad')return {...info,label:'GPS desatualizado'};
 if(v.held)return {...info,state:'warn',label:'Última estimativa GPS'};
 if(info.state==='warn')return {...info,label:'GPS com atualização lenta'};
 return {...info,label:v.estimateMethod==='GPS_MOVEMENT'?'GPS · movimento observado':v.estimateMethod==='GPS_STOPPED'?'GPS · veículo parado':'GPS · estimativa inicial'};
}
function regionalArrivalDisplay(v,target,info,now){
 const display=arrivalDisplay(target,info,now);
 if(display.kind==='countdown'&&display.minutes===0&&(!v.atStop||info.state!=='ok'||now-Date.parse(v.capturedAt)>15000))return {kind:'uncertain',minutes:null};
 return display;
}
function signalSvg(state){
 const bars=['<rect x="2" y="12" width="3" height="6" rx="1"/>','<rect x="8" y="7" width="3" height="11" rx="1"/>','<rect x="14" y="2" width="3" height="16" rx="1"/>'];
 return '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">'+bars.slice(0,state==='ok'?3:state==='warn'?2:1).join('')+'</svg>';
}
function arrivalKey(v){
 return v.scheduled||!vehicleIdentity(v)?arrivalIdentity(v):JSON.stringify([vehicleIdentity(v),String(v.code).trim().toUpperCase(),String(v.direction)]);
}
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
  const cameraAtStart=cameraRevision;
  const state={key:arrivalKey(v),vehicle:v,line:stopLineColors.get(v.code),status:'Buscando itinerário…'};
  arrivalRoute=state;selectedLine=null;lineMapSelection=null;++searchSeq;++stopSeq;++officialSeq;
  stopLayer.clearLayers();officialLayer.clearLayers();
  $('results').replaceChildren();$('only').checked=true;$('fleet').checked=true;
  routeLayer.clearLayers();clearVehicles();fleetLine=null;fleetFailed=false;
  renderArrivals();
  const current=()=>arrivalRoute===state&&seq===routeSeq&&detail===detailSeq&&selectedStop===selection&&(!$('explore').dataset.pane||$('explore').dataset.pane==='arrivals');
  if(Number.isFinite(stop.lat)&&Number.isFinite(stop.lon))L.circleMarker([stop.lat,stop.lon],{radius:9,color:'#fff',weight:3,fillColor:'#2563eb',fillOpacity:1,renderer:approachRenderer??=L.svg(),className:'approach-stop'}).bindTooltip(esc(stop.name||'Ponto selecionado')).addTo(routeLayer);
  try{
    const lines=await api('/lines',{query:v.code});if(!current())return;
    const line=lines.find(l=>v.catalogLineId&&l.id===v.catalogLineId)||lines.find(l=>String(l.code)===String(v.code)&&(v.source==='ARTESP'?l.source==='ARTESP':!l.source||l.source==='SPTrans'));
    if(!line)throw Error('Linha não encontrada');
    state.line=line;stopLineColors.set(v.code,line);
    const paths=await api('/lines/'+encodeURIComponent(line.id)+'/route',{withStops:true});if(!current())return;
    const valid=validLinePaths(paths),verified=arrivalItineraryPaths(valid.filter(p=>v.gtfsDirection==null||String(p.direction)===String(v.gtfsDirection)),v,stop);
    const displayed=verified.length?verified:valid;
    state.approachPaths=approachPaths(verified,stop);
    if(!displayed.length)state.status='Traçado indisponível.';
    else{
      for(const p of displayed){
        L.polyline(p.points,{color:'#fff',weight:10,opacity:.9,interactive:false}).addTo(routeLayer);
        L.polyline(p.points,{color:lineColor(line),weight:6,opacity:.95,interactive:false}).addTo(routeLayer);
      }
      const seenStops=new Set();
      for(const p of verified)for(const s of p.stops||[]){
        if(!s||seenStops.has(s.id)||String(s.id)===String(stop.id)||!Number.isFinite(s.lat)||!Number.isFinite(s.lon))continue;
        seenStops.add(s.id);
        L.circleMarker([s.lat,s.lon],{radius:5,color:lineColor(line),weight:2,fillColor:'#fff',fillOpacity:1,className:'arrival-itinerary-stop'}).bindTooltip(esc(s.name||'Parada do itinerário')).addTo(routeLayer);
      }
      state.status=verified.length?(verified.length>1?'Variantes do itinerário programado':'Itinerário programado')+' · '+v.destination:'Traçado da linha · sentido e passagem neste ponto não confirmados';
    }
  }catch{if(current())state.status='Itinerário indisponível para este ônibus.';}
  if(!current())return;
  renderArrivals();await loadVehicles();if(!current())return;
  renderArrivals();
  const vehicle=[...trackedVehicles.values()].find(e=>matchesArrivalVehicle(v,e.vehicle))?.vehicle;
  const focus=vehicle&&[vehicle.lat,vehicle.lon].every(Number.isFinite)?[vehicle.lat,vehicle.lon]:[stop.lat,stop.lon];
  if(cameraRevision===cameraAtStart){
    map.invalidateSize({pan:false});
    const segment=state.approaches?.find(a=>a.selected);
    const box=segment?L.latLngBounds(segment.points):L.featureGroup(routeLayer.getLayers()).getBounds();
    if(box.isValid()){
      if(vehicle&&focus.every(Number.isFinite))box.extend(focus);
      map.fitBounds(box,{padding:[28,28],maxZoom:17,animate:false});
    }else if(focus.every(Number.isFinite))map.setView(focus,17,{animate:false});
  }
  $('mapa')?.scrollIntoView({behavior:'smooth',block:'start'});
}
function updateApproachMap(){
  const state=arrivalRoute;if(!state)return;
  const chosen=state.approaches?.find(a=>a.selected);
  const fresh=chosen&&vehicleInfo(chosen.vehicle).state==='ok'&&!fleetFailed;
  const key=fresh?JSON.stringify(chosen.points):'';
  if(state.pulseKey!==key){
    state.pulse?.remove();state.pulse=null;state.pulseKey=key;
    if(fresh)state.pulse=L.polyline(chosen.points,{renderer:approachRenderer??=L.svg(),className:'approach-flow',color:'#fff',weight:3,dashArray:'4 13',opacity:.95,interactive:false}).addTo(routeLayer);
  }
  for(const entry of trackedVehicles.values()){
    const item=state.approaches?.find(a=>vehicleIdentity(a.vehicle)===vehicleIdentity(entry.vehicle));
    if(!item||fleetFailed||vehicleInfo(entry.vehicle).state==='bad'){entry.approachTip=null;continue;}
    const label=formatApproachDistance(item.distance);
    entry.approachTip=label;
  }
}
function formatApproachDistance(m){return m<1000?Math.round(m)+' m':(m/1000).toFixed(1).replace('.',',')+' km';}
function approachRadarHtml(state,rows){
  const items=(state.approaches||[]).filter(a=>!fleetFailed&&vehicleInfo(a.vehicle).state!=='bad');
  let html='<section class="approach-radar"><div class="approach-header"><b>Radar de aproximação</b><span>'+esc(fleetFailed?'GPS indisponível':'Distância pelo itinerário')+'</span></div>';
  if(!items.length)return html+'<p class="muted">Aguardando GPS e itinerário confirmados.</p></section>';
  const max=Math.max(1,...items.map(a=>a.distance));
  html+='<div class="approach-track" aria-hidden="true"><span class="approach-track-line"></span><span class="approach-track-stop">●</span>';
  for(const a of items.slice(0,12)){
    const pct=8+84*(1-a.distance/max);
    html+='<span class="approach-track-bus '+(a.selected?'is-selected':'')+'" style="left:'+pct.toFixed(2)+'%">'+BUS_SVG+'</span>';
  }
  html+='</div><div class="approach-track-label"><span>'+esc(formatApproachDistance(max))+'</span><b>Seu ponto</b></div><div class="approach-list">';
  for(const a of items){
    const row=rows.find(r=>!r.scheduled&&matchesArrivalVehicle(r.v,a.vehicle));
    const eta=row?.display.kind==='countdown'?(row.display.minutes===0?'agora':row.display.minutes+' min'):'—';
    html+='<div class="approach-row '+(a.selected?'is-selected':'')+'"><span class="approach-row-icon">'+BUS_SVG+'</span><div><b>'+esc(a.selected?'Ônibus selecionado':'Outro ônibus')+'</b><small>'+esc(formatApproachDistance(a.distance))+' pelo itinerário'+(vehicleInfo(a.vehicle).state!=='ok'?' · GPS lento':'')+'</small></div><strong>'+esc(eta)+'</strong></div>';
  }
  return html+'</div></section>';
}
function vehicleDistanceToStop(v,now){
  if(!map||!selectedStop||fleetFailed)return null;
  const entry=[...trackedVehicles.values()].find(e=>matchesArrivalVehicle(v,e.vehicle));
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
  let html='<h3 class="sr-only">Próximas chegadas</h3>';
  if (failed) html+='<p class="arrival-warning">Previsões desatualizadas.</p>';
  else if (!['ONLINE','NO_PREDICTION'].includes(data.status)) html+=`<p class="arrival-warning">${esc(statusText[data.status] || data.status)}</p>`;
  const rows=reconcileArrivalRows((data.arrivals||[]).map(v=>({...v,reference:v.reference??data.reference,referenceAt:v.referenceAt??referenceTimestamp(v.reference??data.reference,now)??referenceAt})),now).map(v=>{
    const regional=v.source==='ARTESP',scheduled=v.scheduled===true;
    const target=regional||scheduled||v.estimated?Date.parse(v.etaAt):arrivalTimestamp(v.reference??data.reference,v.time,v.referenceAt??referenceAt);
    const gps=scheduled?{state:'scheduled',age:null,label:'Horário programado'}:regional?regionalSignalInfo(v,now,failed):busSignalInfo(v.capturedAt,now,failed||!!v.stale,v.source),quality=regional||scheduled||v.estimated?gps:predictionInfo(v.referenceAt??referenceAt,v.capturedAt,failed||!!v.stale,now);
    const info=quality.state==='bad'?{...gps,state:'bad',label:quality.label}:quality.state==='warn'&&gps.state==='ok'?{...gps,state:'warn',label:quality.label}:gps;
    const display=scheduled?{kind:'scheduled',minutes:null}:regional?regionalArrivalDisplay(v,target,info,now):arrivalDisplay(target,info,now);
    return {v,target,info,display,scheduled};
  }).filter(r=>r.display.kind!=='expired'&&(!r.scheduled||Number.isFinite(r.target)&&r.target>=now)).sort((a,b)=>{
    const rank=r=>r.display.kind==='countdown'?0:r.scheduled?2:1;
    return rank(a)-rank(b)||(a.target??Infinity)-(b.target??Infinity);
  });
  if (!rows.some(r=>!r.scheduled&&r.display.kind==='countdown')&&!failed&&hasRegionalStop(selectedStop)) html+='<p class="muted" style="margin-top:8px">'+(data.updating?'Atualizando GPS…':'Sem previsão GPS confirmada neste momento.')+'</p>';
  else if (!rows.length && !failed && ['ONLINE','NO_PREDICTION'].includes(data.status)) html+='<p class="muted" style="margin-top:8px">Nenhum veículo com previsão agora.</p>';
  if(arrivalRoute){
    const entry=[...trackedVehicles.values()].find(e=>matchesArrivalVehicle(arrivalRoute.vehicle,e.vehicle));
    const gps=entry?vehicleInfo(entry.vehicle):null;
    const position=!entry?'GPS do veículo indisponível.':gps.state==='ok'?'Veículo localizado no mapa.':'Última posição conhecida · '+ageLabel(gps.age)+'.';
    html+=approachRadarHtml(arrivalRoute,rows);
    html+='<p class="arrival-route-status" role="status">'+esc(arrivalRoute.status)+' · '+esc(position)+'</p><button type="button" class="arrival-route-btn" data-clear-arrival-route>Ocultar trajeto</button>';
  }
  let scheduledSection=false;
  for (const group of groupArrivalRows(rows)) {
    const {v,info,display,scheduled,target}=group[0];
    if(scheduled&&!scheduledSection){html+='<p class="arrival-schedule-heading">Horários programados · sem GPS</p>';scheduledSection=true;}
    const mins=display.minutes;
    const state=display.kind==='expired'?'bad':display.kind==='uncertain'&&v.source==='ARTESP'?'warn':info.state;
    const eta=scheduled?`<b>${esc(time(target))}</b>`:display.kind==='countdown'
      ? mins===0?'<b>agora</b>':`<b>${mins}</b><small>min</small>`
      : `<b>${esc(v.time||'—')}</b>${v.source==='ARTESP'?'':'<small>previsto</small>'}`;
    const desc=v.estimated&&v.source!=='ARTESP'?'Estimativa GPS · '+(v.estimateMethod==='GPS_MOVEMENT'?'movimento observado':'velocidade média inicial'):display.kind==='expired'?'Previsão vencida':display.kind==='stale'?'Previsão antiga':display.kind==='uncertain'?'Chegada não confirmada':info.label;
    const tip=scheduled?'Horário programado · sem GPS confirmado':desc+' · '+ageLabel(info.age);
    const key=arrivalKey(v),dist=vehicleDistanceToStop(v,now);
    const shared=hasRegionalStop(selectedStop)&&stopMembers(selectedStop).some(s=>stopProvider(s)==='SPTrans');
    const infoLabel=[shared?(v.source==='ARTESP'?'EMTU':'SPTrans'):'',scheduled?'Programado':v.source==='ARTESP'?(display.kind==='uncertain'?'Aguardando nova posição GPS':info.label):state==='bad'?'Sem atualização':state==='warn'?'GPS instável':v.estimated&&!shared?'Estimado':'',group.length>1?group.length+' ônibus':''].filter(Boolean).join(' · ');
    const chip=stopLineColors.has(v.code)?colorChip(stopLineColors.get(v.code)):selectedLine?.code===v.code?colorChip(selectedLine):'';
    const routeActive=arrivalRoute?.key===key;
    const action=scheduled?'Ver no mapa':routeActive?'Ocultar trajeto':'Ver trajeto no mapa';
    const routeButton=!scheduled&&v.prefix==null?'':`<button type="button" class="arrival-route-btn open-arrival" aria-pressed="${routeActive}" aria-label="${action} · ${esc(v.code)} ${esc(v.destination)}" data-route-key="${esc(key)}">›</button>`;
    html+=`<div class="arrival" data-arrival-key="${esc(key)}" data-route-active="${routeActive}"><span class="eta eta-${state}${mins===0?' now':''}" title="${esc(tip)}"><span class="eta-value">${eta}</span><span class="eta-signal">${scheduled?'':signalSvg(state)}</span><span class="sr-only">${esc(tip)}${dist===null?'':' · '+formatApproachDistance(dist)+' do ponto em linha reta'}</span></span><div class="arrival-main"><b>${chip}${esc(v.code)}</b> <span>${esc(v.destination)}</span>${infoLabel?`<small class="arrival-confidence confidence-${state}">${infoLabel}</small>`:''}</div>${routeButton}</div>`;
    if(group.length>1){
      html+='<div class="arrival-following"><span class="arrival-following-label">Outros ônibus</span><div class="arrival-following-times">';
      for(const other of group.slice(1)){
        const bus=other.v,otherKey=arrivalKey(bus),active=arrivalRoute?.key===otherKey;
        const minutes=other.display.minutes,label=minutes===0?'agora':minutes+' min',signal=other.info.state;
        const quality=bus.estimated?'Estimativa GPS':other.info.label;
        const tip=quality+' · '+ageLabel(other.info.age)+' · Ônibus '+canonicalVehiclePrefix(bus.prefix,bus.source);
        html+='<button type="button" class="arrival-time-option confidence-'+esc(signal)+'" data-arrival-key="'+esc(otherKey)+'" data-route-key="'+esc(otherKey)+'" aria-pressed="'+active+'" aria-label="'+esc('Ver ônibus '+canonicalVehiclePrefix(bus.prefix,bus.source)+' da linha '+bus.code+' · '+label)+'" title="'+esc(tip)+'">'+signalSvg(signal)+'<strong>'+esc(label)+'</strong><span aria-hidden="true">›</span></button>';
      }
      html+='</div></div>';
    }
  }
  const checked=rows.filter(r=>!r.scheduled&&(r.v.source||'SPTrans')==='SPTrans');
  if(checked.length){
    const expanded=panel.querySelector?.('.arrival-diagnostics')?.open===true;
    html+='<details class="arrival-diagnostics"'+(expanded?' open':'')+'><summary>Conferir veículos ('+checked.length+')</summary><div class="arrival-diagnostic-list">';
    for(const r of checked){
      const bus=r.v,eta=r.display.kind==='countdown'?(r.display.minutes===0?'agora':r.display.minutes+' min'):'sem previsão atualizada';
      html+='<div><strong>'+esc(bus.code)+'</strong> · '+esc(canonicalVehiclePrefix(bus.prefix,bus.source))+'<small>'+esc((bus.estimated?'Estimativa GPS':'Previsão oficial')+' · '+eta+' · sentido '+(bus.direction??'não informado'))+'</small></div>';
    }
    html+='</div></details>';
  }
  if(panel.innerHTML!==html){
    const active=document.activeElement;
    const focused=panel.contains(active)?active.dataset.routeKey:null;
    panel.innerHTML=html;
    if(focused){const replacement=[...panel.querySelectorAll('button[data-route-key]')].find(b=>b.dataset.routeKey===focused);replacement?.focus({preventScroll:true});}
  }
}
function mergeStopArrivals(results){
 const rows=[];let available=false,failed=false,degraded=false,unverified=0,updating=false;
 for(const {stop,data} of results){
  if(!data){failed=true;continue;}
  if(data.updating)updating=true;
  const source=data.source||(stopProvider(stop)==='EMTU'?'ARTESP':'SPTrans');
  if(['ONLINE','NO_PREDICTION','SCHEDULE_ONLY'].includes(data.status))available=true;
  else if(data.status==='DEGRADED')degraded=true;else if(data.status==='NO_VERIFIED_STOP')unverified++;else failed=true;
  for(const v of data.arrivals||[]){
   const row={...v,source:v.source||source,boardingStopId:stop.id,reference:v.reference??data.reference,referenceAt:referenceTimestamp(v.reference??data.reference)};
   rows.push(row);
  }
 }
 const directionKey=v=>JSON.stringify([v.catalogLineId,String(v.gtfsDirection??v.direction),routeDestinationKey(v.destination)]);
 const arrivals=reconcileArrivalRows(rows),liveDirections=new Set(arrivals.filter(v=>v.source==='ARTESP'&&!v.scheduled).map(directionKey));
 return {status:available?'ONLINE':degraded?'DEGRADED':failed?'UNAVAILABLE':unverified?'NO_VERIFIED_STOP':'NO_PREDICTION',...(updating?{updating:true}:{}),arrivals:arrivals.filter(v=>v.source!=='ARTESP'||!v.scheduled||!liveDirections.has(directionKey(v)))};
}
async function fetchStopArrivals(stop,recover=false){
 const members=stopMembers(stop);
 const results=await Promise.all(members.map(async s=>{try{return {stop:s,data:await api((s.official?'/official-stops/':'/stops/')+encodeURIComponent(s.id)+'/arrivals',stopProvider(s)==='EMTU'?{allLines:true}:recover?{recover:true,lat:s.lat,lon:s.lon}:{})};}catch{return {stop:s,data:null};}}));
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
  selectedStop = { ...s, official: true };alertStopLines=[];publishAlertContext();
  stopLineColors=new Map();
  arrivalSnapshot = null;
  $('detail').innerHTML = `
    <div class="panel-head stop-detail-heading"><h2 class="stop-name">${esc(compactStopName(s))}</h2>${stopActions()}<button id="closeOfficial" type="button" class="icon-btn" aria-label="Fechar ponto">×</button></div>
    <div id="arrivals" class="card arrivals"><p class="loading">Consultando previsão oficial…</p></div>
`;
  $('closeOfficial').onclick = () => { clearArrivalRoute(); ++detailSeq; selectedStop = null;publishAlertContext(); $('detail').innerHTML = emptyDetail(); refresh(); };
  bindStopActions();
  loadArrivals(selectedStop, seq);
  $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetView() {
  clearRadar();clearArrivalRoute();
  ++routeSeq; ++searchSeq; ++detailSeq;
  selectedLine = null; selectedStop = null;lineMapSelection=null;alertPaths=[];alertStopLines=[];publishAlertContext();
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
window.addEventListener('bso:alerts-ready',()=>{renderQuickLinks();renderFavorites();publishAlertContext();});
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(()=>{});
setInterval(() => { if(document.visibilityState==='hidden')return;renderHealth(); renderArrivals(); trackedVehicles.forEach(updateVehicleAppearance); updateApproachMap(); syncVehiclePositions(); for(const card of nearbyCards)if(card.data){const html=nearbyArrivalHtml(card.data);if(card.detail.innerHTML!==html)card.detail.innerHTML=html;} }, 5000);

const initialQuery = new URLSearchParams(location.search).get('q');
if (location.hash === '#mapa' || initialQuery) {
  start();
  if (initialQuery) search(initialQuery.trim());
}
