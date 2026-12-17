import re

ICONS={
 'bus':'<rect x="4" y="3" width="16" height="16" rx="3"/><path d="M4 11h16M7 19v2m10-2v2M7 15h1m8 0h1"/>',
 'gear':'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>',
 'search':'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
 'clock':'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 'route':'<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h9a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h9"/>',
 'star':'<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.6-4.5 6.4-.9z"/>',
 'locate':'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>'
}
def icon(name):
    return '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ICONS[name]+'</svg>'
def sub(s,a,b):
    if a not in s: raise RuntimeError('Redesign: elemento ausente: '+a[:60])
    return s.replace(a,b,1)
def redesign_html(html):
    html=sub(html,'<link rel="stylesheet" href="/style.css">','<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/redesign.css">')
    html=sub(html,'<main id="explore" hidden>','<main id="explore" class="mode-arrivals" hidden>')
    html=re.sub(r'<div class="appbar-brand">.*?</div>', '<div class="appbar-brand"><span class="brand-mark">'+icon('bus')+'</span><div><span class="wordmark">busqueseu<span>ônibus</span></span></div></div>',html,count=1,flags=re.S)
    html=sub(html,'<div class="appbar-brand">','<button type="button" id="routeBack" class="route-header-back" aria-label="Voltar aos trajetos" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button><div class="appbar-brand">')
    html=sub(html,'    <div class="status"','    <div class="header-right"><div class="status"')
    html=sub(html,'    </div>\n  </header>\n\n  <div class="workspace">','    </div><button class="icon-btn settings-gear" type="button" data-mobile-settings aria-label="Configurações" title="Configurações">'+icon('gear')+'</button></div>\n  </header>\n\n  <div class="workspace">')
    html=re.sub(r'<div class="panel-head">\s*<h2 class="panel-title">Encontre sua linha</h2>\s*</div>','',html,count=1)
    html=sub(html,'<form id="searchMap" class="search compact">','<form id="searchMap" class="search compact">'+icon('search'))
    html=sub(html,'placeholder="Linha, destino ou prefixo"','placeholder="Linha ou destino" enterkeyhint="search"')
    html=re.sub(r'<div class="quick">.*?</div>', '<div class="main-nav" role="tablist" aria-label="Navegação"><button type="button" role="tab" aria-selected="true" data-pane="arrivals">'+icon('clock')+'Chegadas</button><button type="button" role="tab" aria-selected="false" data-pane="trip" data-trip-planner>'+icon('route')+'De / Para</button><button type="button" role="tab" aria-selected="false" data-pane="favorites">'+icon('star')+'Favoritos</button></div><div class="quick"><button id="locate" type="button" class="text-btn">'+icon('locate')+'Minha localização</button><button id="reset" type="button" class="text-btn">Limpar</button></div>',html,count=1,flags=re.S)
    html=sub(html,'<button id="reset" type="button" class="text-btn">Limpar</button>','<button id="addressToggle" type="button" class="text-btn" aria-expanded="false" aria-controls="addressSearch">'+icon('search')+'Buscar endereço</button><button id="reset" type="button" class="text-btn">Limpar</button>')
    html=sub(html,'<details class="panel-block filters">','<form id="addressSearch" class="address-search" hidden><label class="sr-only" for="addressQuery">Endereço</label><div class="address-input"><input id="addressQuery" type="search" placeholder="Rua, número ou local" autocomplete="off" required><button class="btn small" type="submit">Buscar</button></div><p id="addressStatus" class="muted" role="status"></p><div id="addressChoices"></div></form><details class="panel-block filters">')
    html=sub(html,'      </div>\n\n      <div class="panel-scroll">','<div id="journeyEndpoints" class="journey-endpoints" hidden><div class="journey-addresses"><div><i></i><span id="journeyOrigin"></span></div><div><i></i><span id="journeyDest"></span></div></div><div class="journey-endpoint-actions"><button type="button" id="journeyBack" class="text-btn" hidden>‹ Opções</button><button type="button" id="journeyEdit" class="text-btn">Editar</button></div></div>\n      </div>\n\n      <div class="panel-scroll">')
    html=sub(html,'<div id="journeyEndpoints"','<div id="journeyTopSummary" class="journey-top-summary" hidden></div><div id="journeyEndpoints"')
    html=sub(html,'<div class="panel-scroll">','<div class="panel-scroll"><div id="journeyHandle" class="journey-handle" role="slider" tabindex="0" aria-label="Altura do painel de trajetos" aria-valuemin="27" aria-valuemax="72" aria-valuenow="48" aria-orientation="vertical"><span></span></div><section id="arrivalPane"><button type="button" class="btn ghost full journey-return" id="returnToJourney" hidden>‹ Voltar ao itinerário</button>')
    html=sub(html,'        <section id="mapQuickLinks" class="favorites" hidden></section>\n        <section id="mapFavorites" class="favorites" hidden aria-label="Meus pontos favoritos"></section>','')
    html=sub(html,'      </div>\n    </aside>','        </section><section id="favoritePane" hidden><div class="section-bar"><h2 class="sr-only">Favoritos</h2><button id="editFavorites" type="button" class="text-btn" aria-pressed="false">Editar</button></div><p id="noFavorites" class="muted">Nenhum favorito salvo.</p><section id="mapFavorites" class="favorites" hidden aria-label="Meus pontos favoritos"></section><section id="mapQuickLinks" class="favorites" hidden></section><button id="clearFavoriteRecords" class="text-btn clear-favorite-records" type="button" disabled>Limpar registros</button></section>\n      </div>\n    </aside>')
    m=re.search(r'<dialog id="tripPlanner"[\s\S]*?</dialog>',html)
    if not m:raise RuntimeError('Planejador ausente')
    trip=m[0].replace('<dialog id="tripPlanner" class="trip-dialog" aria-label="Planejar trajeto">','<section id="tripPlanner" class="trip-pane" aria-label="Planejar trajeto" hidden>').replace('</dialog>','</section>')
    trip=re.sub(r'<button type="button" class="icon-btn" onclick="this.closest\(\'dialog\'\).close\(\)" aria-label="Fechar">×</button>','',trip)
    html=html[:m.start()]+html[m.end():]
    html=sub(html,'<section id="favoritePane" hidden>',trip+'<section id="favoritePane" hidden>')
    html=sub(html,'<div id="map"></div>','<div id="map"></div><button type="button" id="mapLocate" class="icon-btn map-locate" aria-label="Minha localização">'+icon('locate')+'</button>')
    html=sub(html,'<div id="mapNotice"','<div id="journeyLegend" class="journey-legend" hidden><span><i style="--legend-color:#168346">●</i>Origem</span><span><i style="--legend-color:#087f83">'+icon('bus')+'</i>Embarque</span><span><i style="--legend-color:#a85413">⇄</i>Baldeação</span><span><i style="--legend-color:#df711d">'+icon('bus')+'</i>Desembarque</span><span><i style="--legend-color:#c83232">●</i>Destino</span><span><i class="walk-legend"></i>A pé</span></div><div id="mapNotice"')
    html=sub(html,'<dialog id="mobileSettings"','<dialog id="clearFavoritesDialog" class="settings-dialog" aria-labelledby="clearFavoritesTitle"><h2 id="clearFavoritesTitle">Limpar registros?</h2><p>Isso remove os itinerários, as linhas e os pontos favoritos, além das buscas recentes deste aparelho.</p><div class="clear-favorites-actions"><button id="cancelClearFavorites" type="button" class="btn ghost">Cancelar</button><button id="confirmClearFavorites" type="button" class="btn">Limpar</button></div></dialog><dialog id="mobileSettings"')
    html=html.replace('id="mobileSettings" style="max-width:90vw;border:1px solid #cbd5e1;border-radius:16px;padding:20px;color:#163c6a"','id="mobileSettings" class="settings-dialog"')
    html=re.sub(r'<div class="status"[^>]*>.*?</div>', '', html, count=1, flags=re.S)
    html=html.replace('Camadas do mapa','Opções do mapa')
    filters=re.search(r'<details class="panel-block filters">.*?</details>',html,re.S)[0]
    html=sub(html,filters,'')
    html=sub(html,'<hr><section aria-label="Aparência">','<hr>'+filters+'<hr><section aria-label="Aparência">')
    html=html.replace('Ponto GTFS','Ponto de ônibus').replace('Ponto Olho Vivo','Ponto com previsão ao vivo')
    html=html.replace(' style="width:100%;padding:10px;margin:12px 0"','')
    html=re.sub(r'id="updateBanner" hidden role="status" style="[^"]+"','id="updateBanner" class="update-banner" hidden role="status"',html)
    html=html.replace('content="#163c6a"','content="#174b65"')
    html=html.replace('Paradas de corredor do Olho Vivo, com previsão.','Paradas de corredor com previsão.').replace('Olho Vivo','SPTrans')
    return html

def redesign_app(app):
    app=app.replace("NO_VERIFIED_STOP: 'Ponto sem correspondência oficial',", "NO_VERIFIED_STOP: 'Ponto sem correspondência oficial', SCHEDULE_ONLY: 'Horário programado · sem previsão ao vivo',")
    app=app.replace("api('/vehicles', { ...bounds(), line })", "api('/vehicles', { ...bounds(), line, lineId:selectedLine?.id })")
    app=app.replace("${esc(name)}</span><span class=\"result-go\"", "${esc(name)}${line?.source?' · '+esc(line.source):''}</span><span class=\"result-go\"")
    app=app.replace("<span class=\"source-label\">SPTrans · Olho Vivo</span>", "<span class=\"source-label\">'+(data.status==='SCHEDULE_ONLY'?'Horários programados':'SPTrans · Olho Vivo')+'</span>")
    app=app.replace("  L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);", "", 1)
    app=sub(app,"async function showNearby(pos){","async function showNearby(pos,addressName){")
    app=sub(app,"h.textContent='Pontos próximos';el.append(h);","h.textContent=addressName?'Pontos próximos ao endereço':'Pontos próximos';el.append(h);if(addressName){const label=document.createElement('p');label.className='nearby-address';label.textContent=addressName;el.append(label);}")
    app=sub(app,"function locate() {","let locationAttempt=0;\nfunction locate(automatic=false) {\n  const attempt=++locationAttempt,initialSearch=searchSeq,initialDetail=detailSeq;\n  const stillCurrent=()=>attempt===locationAttempt&&document.getElementById('explore').dataset.pane==='arrivals'&&(!automatic||(searchSeq===initialSearch&&detailSeq===initialDetail));\n  window.BSO_PANE?.('arrivals');")
    app=app.replace("const pos = [p.coords.latitude, p.coords.longitude];","if(!stillCurrent())return;\n    const pos = [p.coords.latitude, p.coords.longitude];",1)
    app=app.replace("notice(window.BSO_MOBILE?.locationMessage(e)||'Não foi possível obter a localização.', 'warn');","if(stillCurrent())notice(window.BSO_MOBILE?.locationMessage(e)||'Não foi possível obter a localização.', 'warn');",1)
    app=sub(app,"async function search(query) {","async function search(query) {\n  window.BSO_PANE?.('arrivals');")
    app=sub(app,"async function chooseLine(line, fit = false, focusStop = null) {","async function chooseLine(line, fit = false, focusStop = null) {\n  window.BSO_PANE?.('arrivals');")
    app=app.replace("function showOfficial(s) {","function showOfficial(s) {\n  window.BSO_PANE?.('arrivals');")
    app=app.replace("async function showStop(id) {","async function showStop(id) {\n  window.BSO_PANE?.('arrivals');")
    app=app.replace("btn.textContent=s.name+' · '+Math.round(map.distance(pos,[s.lat,s.lon]))+' m em linha reta';","btn.innerHTML='<span class=\"nearby-icon\">'+STOP_PIN_SVG+'</span><span class=\"nearby-name\">'+esc(compactStopName(s))+'</span><span class=\"nearby-distance\" title=\"Distância em linha reta\">'+Math.round(map.distance(pos,[s.lat,s.lon]))+' m</span><span aria-hidden=\"true\">›</span>';")
    app=app.replace("h.textContent='Pontos próximos'","h.textContent='Pontos próximos'")
    app=app.replace("btn.onclick=()=>{map.setView([s.lat,s.lon],17);showStop(s);};","btn.onclick=()=>{el.querySelectorAll('button').forEach(b=>b.classList.remove('active'));btn.classList.add('active');map.setView([s.lat,s.lon],17);showStop(s);};")
    app=app.replace("    const chip=stopLineColors.has(v.code)?colorChip(stopLineColors.get(v.code)):selectedLine?.code===v.code?colorChip(selectedLine):'';","    const color=lineColor(stopLineColors.get(v.code)|| (selectedLine?.code===v.code?selectedLine:null));\n    const chip='';")
    app=app.replace('html+=`<div class="arrival" data-arrival-key=','html+=`<div class="arrival" style="--route-color:${color}" data-arrival-key=')
    app=sub(app,"async function loadStops() {","async function loadStops() {\n  if(document.getElementById('explore').classList.contains('show-route')){++stopSeq;stopLayer?.clearLayers();return;}")
    app=sub(app,"async function loadOfficial() {","async function loadOfficial() {\n  if(document.getElementById('explore').classList.contains('show-route')){++officialSeq;officialLayer?.clearLayers();return;}")
    app=sub(app,"async function loadVehicles() {","async function loadVehicles() {\n  if(document.getElementById('explore').classList.contains('show-route')){++vehicleSeq;clearVehicles();return;}")
    app += '''
window.BSO_PANE = (name,route=false) => {
  const root=$('explore');
  const current=root.dataset.pane,wasRoute=root.classList.contains('show-route');
  if(current===name && !route && !root.classList.contains('show-route'))return;
  if(name!=='arrivals'){clearRadar();clearArrivalRoute();}
  if(!route)window.BSO_CLOSE_JOURNEY_STOP?.();
  root.dataset.pane=name;
  if(current!==name){
    root.querySelector('.workspace').scrollTop=0;
    root.querySelector('.panel-scroll').scrollTop=0;
    window.BSO_EDIT_FAVORITES?.(false);
  }
  root.classList.remove('mode-arrivals','mode-trip','mode-favorites','show-route');
  root.classList.add('mode-'+name);
  if(route)root.classList.add('show-route');
  $('arrivalPane').hidden=name!=='arrivals';
  $('tripPlanner').hidden=name!=='trip';
  $('favoritePane').hidden=name!=='favorites';
  updateFavoriteControls();
  document.querySelectorAll('[data-pane]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.pane===name)));
  root.dispatchEvent(new CustomEvent('bso:pane',{detail:{name,route}}));
  if(map){if(wasRoute&&!route){routeLayer.clearLayers();refresh();}if(name==='arrivals'&&selectedStop&&!selectedLine&&!arrivalRoute)activateStopRadar(selectedStop);requestAnimationFrame(()=>map.invalidateSize());}
};
document.querySelectorAll('[data-pane="arrivals"],[data-pane="favorites"]').forEach(b=>b.addEventListener('click',()=>window.BSO_PANE(b.dataset.pane)));
window.BSO_SHOW_ADDRESS = p => {
  if(!Number.isFinite(p.lat)||!Number.isFinite(p.lon))return;
  window.BSO_PANE('arrivals');start();if(!map)return;
  resetView();map.invalidateSize();const pos=[p.lat,p.lon];
  locationLayer.clearLayers();
  const marker=L.marker(pos,{icon:L.divIcon({className:'address-pin',html:'<span></span>',iconSize:[26,34],iconAnchor:[13,34]})}).addTo(locationLayer);
  marker.bindTooltip(esc(p.name),{direction:'top',offset:[0,-28]});
  map.setView(pos,17);marker.openTooltip();showNearby(pos,p.name);
  document.querySelector('#explore .workspace')?.scrollTo({top:0,behavior:'auto'});window.scrollTo({top:0,behavior:'auto'});
};
window.BSO_EDIT_FAVORITES=editing=>{
  $('favoritePane').classList.toggle('is-editing',editing);
  $('editFavorites').setAttribute('aria-pressed',String(editing));
  $('editFavorites').textContent=editing?'Concluir':'Editar';
};
$('editFavorites').onclick=()=>window.BSO_EDIT_FAVORITES(!$('favoritePane').classList.contains('is-editing'));
$('clearFavoriteRecords').onclick=()=>{$('clearFavoritesDialog').showModal();};
$('cancelClearFavorites').onclick=()=>$('clearFavoritesDialog').close();
$('confirmClearFavorites').onclick=()=>{clearFavoriteRecords();$('clearFavoritesDialog').close();};
$('mapLocate').onclick=()=>{if($('explore').classList.contains('show-route'))window.BSO_FOCUS_PASSENGER?.();else locate();};
window.BSO_PANE('arrivals');
start();
window.addEventListener('DOMContentLoaded',()=>{if(window.BSO_MOBILE&&$('explore').dataset.pane==='arrivals'&&!selectedLine&&!selectedStop)locate(true);},{once:true});
'''
    app=app.replace('<small>Previsão Olho Vivo</small>','')
    app=app.replace('<span class="source-label">\'+(data.status===\'SCHEDULE_ONLY\'?\'Horários programados\':\'SPTrans · Olho Vivo\')+\'</span>','')
    app=app.replace('Ponto Olho Vivo','Ponto de ônibus').replace(' · Olho Vivo','').replace('Olho Vivo','SPTrans')
    return app
