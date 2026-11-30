'use strict';
/* BusqueSeuÔnibus — camada de interface (mapa + painel em três passos) */

const $ = id => document.getElementById(id);

let map, stopLayer, vehicleLayer, routeLayer, locationLayer, officialLayer;
let officialSeq = 0, selectedLine = null, selectedStop = null;
let stopSeq = 0, vehicleSeq = 0, searchSeq = 0, detailSeq = 0, routeSeq = 0;
let moveTimer, watching = false;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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
  return r.json();
};

/* ---------- status da conexão ---------- */
function setStatus(status) {
  const el = $('health');
  if (!el) return;
  el.textContent = statusText[status] || status;
  const pill = el.closest('.status');
  if (!pill) return;
  pill.dataset.state = status === 'ONLINE' ? 'ok'
    : status === 'TOKEN_MISSING' ? 'warn'
    : (status === 'AUTH_FAILED' || status === 'UNAVAILABLE') ? 'bad'
    : 'warn';
  pill.title = statusText[status] || status;
}
function setStatusError(message) {
  const el = $('health');
  if (!el) return;
  el.textContent = message;
  const pill = el.closest('.status');
  if (pill) { pill.dataset.state = 'bad'; pill.title = message; }
}

/* ---------- aviso sobre o mapa ---------- */
function notice(message, tone = 'info') {
  const el = $('mapNotice');
  if (!el) return;
  el.textContent = message;
  el.dataset.tone = tone;
}

/* ---------- estado inicial do painel ---------- */
function emptyDetail() {  return `<div class="empty">
    <p class="eyebrow">Comece por aqui</p>
    <h2>Escolha um ponto no mapa</h2>
    <p class="muted">Arraste o mapa, aproxime até ver os pontos verdes e clique em uma parada para consultar linhas e previsões.</p>
    <ol class="howto">
      <li><span>1</span><div><b>Busque a linha</b><small>Digite o número (ex.: 1016-10) ou o destino.</small></div></li>
      <li><span>2</span><div><b>Escolha o ponto</b><small>Clique em um ponto verde próximo de onde você está.</small></div></li>
      <li><span>3</span><div><b>Acompanhe ao vivo</b><small>Ônibus laranja no mapa e previsões no painel.</small></div></li>
    </ol>
  </div>`;
}

const clearEmptyDetail = () => {
  if ($('detail')?.querySelector('.empty')) $('detail').innerHTML = '';
};

/* ---------- mapa ---------- */
const BUS_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 2h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-1v2a1 1 0 0 1-2 0v-2H9v2a1 1 0 0 1-2 0v-2H6a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Zm0 3v5h12V5H6Zm1.5 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm9 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"/></svg>';

const stopIcon = selected => {
  const size = selected ? 24 : 18;
  return L.divIcon({
    className: 'stop-marker' + (selected ? ' is-selected' : ''),
    html: BUS_SVG,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
};
const officialIcon = () => L.divIcon({
  className: 'official-marker',
  html: BUS_SVG,
  iconSize: [20, 20],
  iconAnchor: [10, 10]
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
      loadVehicles();
      if (selectedStop) loadArrivals(selectedStop, detailSeq);
    }, 30000);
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
    L.circle(pos, { radius: p.coords.accuracy, color: '#2a72c9', fillOpacity: .08 }).addTo(locationLayer);
    L.circleMarker(pos, { radius: 8, color: '#fff', weight: 3, fillColor: '#2a72c9', fillOpacity: 1 })
      .bindTooltip('Você está aqui').addTo(locationLayer);
    map.setView(pos, 16);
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

/* ---------- pontos GTFS ---------- */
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
    for (const s of stops) {
      const marker = L.marker([s.lat, s.lon], { icon: stopIcon(s.id === selected) }).addTo(stopLayer);
      marker.bindTooltip(esc(s.name));
      marker.on('click', () => showStop(s.id));
    }
  } catch (e) {
    if (seq === stopSeq) notice('Não foi possível carregar os pontos. Aproxime ou tente novamente.', 'warn');
  }
}

/* ---------- veículos ao vivo ---------- */
async function loadVehicles() {
  if (!map) return;
  const seq = ++vehicleSeq;
  if (!$('fleet').checked || !selectedLine) { vehicleLayer.clearLayers(); return; }
  try {
    const data = await api('/vehicles', { ...bounds(), line: selectedLine.code });
    if (seq !== vehicleSeq) return;
    vehicleLayer.clearLayers();
    setStatus(data.status);
    for (const v of data.vehicles) {
      const icon = L.divIcon({
        className: 'vehicle-marker',
        html: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 2h12a3 3 0 0 1 3 3v11a3 3 0 0 1-2 2.83V21a1 1 0 0 1-2 0v-2h-2v2a1 1 0 0 1-2 0v-2H9v2a1 1 0 0 1-2 0v-2H5a3 3 0 0 1-2-2.83V5a3 3 0 0 1 3-3Zm0 3v6h12V5H6Zm1.75 9.5a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5Zm8.5 0a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5Z"/></svg>',
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      L.marker([v.lat, v.lon], { icon })
        .bindPopup(`<div class="popup"><b>${esc(v.line)}</b><span>${esc(v.destination)}</span><small>Prefixo ${esc(v.prefix)} · GPS ${esc(time(v.capturedAt))}</small></div>`)
        .addTo(vehicleLayer);
    }
  } catch (e) {
    if (seq === vehicleSeq) {
      vehicleLayer.clearLayers();
      setStatusError('Erro na consulta de GPS');
    }
  }
}

/* ---------- busca ---------- */
function addResult(code, name, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'result';
  b.innerHTML = `<span class="result-code">${esc(code)}</span><span class="result-name">${esc(name)}</span><span class="result-go" aria-hidden="true">→</span>`;
  b.onclick = onClick;
  $('results').append(b);
}

async function search(query) {
  start();
  if (!map) return;
  const seq = ++searchSeq;
  $('mapQuery').value = query;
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
    for (const l of lines) addResult(l.code, l.name, () => chooseLine(l));
    if (lines.length === 1 && /^\d{4}-\d{2}$/.test(query.trim())) chooseLine(lines[0], true);
  } catch (e) {
    if (seq === searchSeq) $('results').innerHTML = '<p class="muted">Não foi possível buscar agora. Tente novamente.</p>';
  }
}

async function chooseLine(line, fit = false) {
  const seq = ++routeSeq;
  selectedLine = line;
  clearEmptyDetail();
  $('results').innerHTML = `
    <div class="panel-head"><span class="panel-title">Linha selecionada</span><button id="clearLine" type="button" class="icon-btn" title="Remover seleção" aria-label="Remover seleção">×</button></div>
    <div class="selected-line"><span class="line-code">${esc(line.code)}</span><div><h2>${esc(line.name)}</h2><p>${esc(line.id !== line.code ? 'Código interno ' + line.id : 'Posições ao vivo no mapa')}</p></div></div>
    <button id="fitRoute" type="button" class="btn ghost full">Ver itinerário no mapa</button>
    <p class="muted" style="margin-top:10px">Aproxime o mapa e clique em um ponto verde para ver as previsões.</p>`;
  $('clearLine').onclick = resetView;
  routeLayer.clearLayers();
  refresh();
  try {
    const paths = await api('/lines/' + encodeURIComponent(line.id) + '/route');
    if (seq !== routeSeq) return;
    for (const p of paths) {
      if (p.points.length) {
        L.polyline(p.points, {
          color: p.direction === '0' ? '#087c57' : '#6a4bb2',
          weight: 4, opacity: .62, interactive: false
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

/* ---------- detalhe de ponto GTFS ---------- */
const time = v => {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d)) return '—';
  return d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
};

const hhmmToMin = value => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? '').trim());
  return m ? (+m[1]) * 60 + (+m[2]) : null;
};
const nowMinSP = () => hhmmToMin(
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
);
function minutesLeft(reference, arrival) {
  const at = hhmmToMin(arrival);
  if (at == null) return null;
  const base = hhmmToMin(reference) ?? nowMinSP();
  let d = at - base;
  if (d > 720) d -= 1440;
  if (d < -720) d += 1440;
  return Math.max(0, d);
}

async function showStop(id) {
  const seq = ++detailSeq;
  selectedStop = null;
  $('detail').innerHTML = '<p class="loading">Carregando ponto…</p>';
  try {
    const d = await api('/stops/' + encodeURIComponent(id));
    if (seq !== detailSeq) return;
    selectedStop = d.stop;

    $('detail').innerHTML = `
      <div class="panel-head"><span class="panel-title">Ponto ${esc(d.stop.id)}</span><button id="closeStop" type="button" class="icon-btn" aria-label="Fechar ponto">×</button></div>
      <h2 class="stop-name">${esc(d.stop.name)}</h2>
      <p class="muted">${esc(d.stop.description)}</p>
      <div id="arrivals" class="card arrivals"><p class="loading">Consultando previsão oficial…</p></div>
      <div class="section-head"><h3>Linhas neste ponto</h3><span class="count">${d.lines.length} ${d.lines.length === 1 ? 'sentido' : 'sentidos'}</span></div>
      <div id="stopLines"></div>
      <p class="footnote">Intervalos do GTFS são planejados — não são contagem regressiva nem garantia de chegada.</p>`;

    $('closeStop').onclick = () => { ++detailSeq; selectedStop = null; $('detail').innerHTML = emptyDetail(); loadStops(); };

    for (const l of d.lines) {
      const row = document.createElement('div');
      row.className = 'entry';
      row.innerHTML = `<div class="entry-head"><span class="entry-code">${esc(l.code)}</span><span class="entry-dest">${esc(l.destination)}</span></div>
        <p class="muted">${l.headwayMinutes == null ? 'Sem faixa programada encontrada' : `Intervalo previsto: ${l.headwayMinutes} min · ${time(l.windowStart)}–${time(l.windowEnd)}`}</p>`;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ghost small';
      b.textContent = 'Ver no mapa';
      b.onclick = () => chooseLine(l);
      row.append(b);
      $('stopLines').append(row);
    }

    loadStops();
    loadArrivals(d.stop, seq);
    $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    if (seq === detailSeq) $('detail').innerHTML = '<p class="muted">Erro ao consultar este ponto. Tente outro.</p>';
  }
}

async function loadArrivals(stop, seq) {
  try {
    const a = await api((stop.official ? '/official-stops/' : '/stops/') + encodeURIComponent(stop.id) + '/arrivals');
    if (seq !== detailSeq || !$('arrivals')) return;

    let html = `<div class="panel-head"><h3 class="panel-title">Previsão oficial</h3><span class="badge${a.status === 'ONLINE' ? '' : ' warn'}">${esc(statusText[a.status] || a.status)}</span></div>`;
    if (a.reference) html += `<p class="muted">Referência ${esc(a.reference)} · atualiza a cada 30 s</p>`;
    if (!a.arrivals.length) html += '<p class="muted" style="margin-top:8px">Nenhum veículo previsto agora.</p>';
    for (const v of a.arrivals) {
      const mins = minutesLeft(a.reference, v.time);
      const eta = mins == null
        ? `<b>${esc(v.time)}</b>`
        : mins === 0
          ? '<b>agora</b>'
          : `<b>${mins}</b><small>min</small>`;
      const when = mins == null
        ? `Previsto para ${esc(v.time)}`
        : mins === 0
          ? `Chegando · previsto ${esc(v.time)}`
          : `Chega às ${esc(v.time)} · em ${mins} min`;
      const label = `Linha ${v.code} para ${v.destination}, ${mins == null ? 'previsto para ' + v.time : mins === 0 ? 'chegando agora' : 'em ' + mins + ' minutos'}`;
      html += `<div class="arrival" aria-label="${esc(label)}"><span class="eta${mins === 0 ? ' now' : ''}">${eta}</span><div class="arrival-main"><b>${esc(v.code)}</b> <span>${esc(v.destination)}</span><small>${when} · veículo ${esc(v.prefix)}</small></div></div>`;
    }
    $('arrivals').innerHTML = html;
  } catch (e) {
    if (seq === detailSeq && $('arrivals')) $('arrivals').innerHTML = '<p class="muted">Previsão oficial temporariamente indisponível.</p>';
  }
}

/* ---------- pontos oficiais Olho Vivo ---------- */
async function loadOfficial() {
  if (!map) return;
  const seq = ++officialSeq;
  officialLayer.clearLayers();
  if (!$('official').checked || map.getZoom() < 14) return;
  try {
    const data = await api('/official-stops', bounds());
    if (seq !== officialSeq) return;
    if (data.status !== 'ONLINE') { setStatus(data.status); return; }
    for (const s of data.stops) {
      L.marker([s.lat, s.lon], { icon: officialIcon() })
        .bindTooltip(esc(s.name) + ' · Olho Vivo')
        .on('click', () => showOfficial(s))
        .addTo(officialLayer);
    }
  } catch (e) {
    if (seq === officialSeq) setStatusError('Erro nos pontos oficiais');
  }
}

function showOfficial(s) {
  const seq = ++detailSeq;
  selectedStop = { ...s, official: true };
  $('detail').innerHTML = `
    <div class="panel-head"><span class="panel-title">Ponto Olho Vivo · ${esc(s.id)}</span><button id="closeOfficial" type="button" class="icon-btn" aria-label="Fechar ponto">×</button></div>
    <h2 class="stop-name">${esc(s.name)}</h2>
    <p class="muted">${esc(s.description)}</p>
    <div id="arrivals" class="card arrivals"><p class="loading">Consultando previsão oficial…</p></div>
    <p class="footnote">Esta camada usa a identificação do Olho Vivo. Para o catálogo completo de linhas e frequências, selecione um ponto GTFS verde.</p>`;
  $('closeOfficial').onclick = () => { ++detailSeq; selectedStop = null; $('detail').innerHTML = emptyDetail(); };
  loadArrivals(selectedStop, seq);
  $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- limpar ---------- */
function resetView() {
  ++routeSeq; ++searchSeq; ++detailSeq;
  selectedLine = null; selectedStop = null;
  routeLayer?.clearLayers();
  stopLayer?.clearLayers();
  vehicleLayer?.clearLayers();
  officialLayer?.clearLayers();
  locationLayer?.clearLayers();
  $('results').replaceChildren();
  $('detail').innerHTML = emptyDetail();
  $('only').checked = false;
  $('mapQuery').value = '';
  if (map) refresh();
}

/* ---------- eventos ---------- */
$('searchHome').onsubmit = e => { e.preventDefault(); const q = $('homeQuery').value.trim(); if (q) search(q); };
$('searchMap').onsubmit = e => { e.preventDefault(); const q = $('mapQuery').value.trim(); if (q) search(q); };
$('near').onclick = () => locate();
$('locate').onclick = () => locate();
$('only').onchange = () => loadStops();
$('fleet').onchange = () => loadVehicles();
$('official').onchange = () => loadOfficial();
$('reset').onclick = () => resetView();

document.addEventListener('keydown', e => {
  if (e.key !== '/' || $('explore').hidden) return;
  if (/^(input|textarea|select)$/i.test(document.activeElement?.tagName || '')) return;
  e.preventDefault();
  $('mapQuery').focus();
});

api('/status').then(s => setStatus(s.olhoVivo)).catch(() => setStatusError('Serviço local indisponível'));

/* link direto: /#mapa  ou  /?q=1016-10 */
const initialQuery = new URLSearchParams(location.search).get('q');
if (location.hash === '#mapa' || initialQuery) {
  start();
  if (initialQuery) search(initialQuery.trim());
}
