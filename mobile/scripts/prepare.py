import pathlib, shutil, re, subprocess, tempfile, tarfile, gzip, hashlib
from catalog import generate
from update_metadata import write_metadata
from redesign import redesign_html, redesign_app
ROOT=pathlib.Path(__file__).resolve().parents[2]
MOBILE=ROOT/'mobile'
WWW=MOBILE/'www'
STATIC=ROOT/'src/main/resources/static'
if WWW.exists(): shutil.rmtree(WWW)
shutil.copytree(STATIC,WWW)
catalog_path=WWW/'catalog.json'
generate(ROOT/'data/gtfs.zip',catalog_path)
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
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(['npm.cmd' if __import__('os').name=='nt' else 'npm','pack','@tomickigrzegorz/leaflet-rotate@0.3.0','--ignore-scripts','--pack-destination',tmp,'--silent'],cwd=MOBILE,check=True)
    archive=next(pathlib.Path(tmp).glob('*.tgz'))
    with tarfile.open(archive) as tar:
        for name in ('dist/leaflet-rotate.umd.min.js','dist/leaflet-rotate.css','LICENSE'):
            target=vendor/pathlib.Path(name).name
            target.write_bytes(tar.extractfile('package/'+name).read())
p=WWW/'index.html'
html=p.read_text(encoding='utf-8')
html=re.sub(r'<link[^>]*href="https://unpkg.com/leaflet[^>]*>', '<link rel="stylesheet" href="/vendor/leaflet/leaflet.css"><link rel="stylesheet" href="/vendor/leaflet/leaflet-rotate.css">',html)
html=re.sub(r'<script[^>]*src="https://unpkg.com/leaflet[^>]*></script>', '<script defer src="/vendor/leaflet/leaflet.js"></script><script defer src="/vendor/leaflet/leaflet-rotate.umd.min.js"></script>',html)
html=html.replace('<script defer src="/app.js"></script>','<script defer src="/mobile.js"></script>\n  <script defer src="/app.js"></script>')
html=html.replace('</body>','''<dialog id="mobileSettings" style="max-width:90vw;border:1px solid #cbd5e1;border-radius:16px;padding:20px;color:#163c6a">
<form id="mobileTokenForm"><h2>Configurar SPTrans</h2><p>Informe a chave Olho Vivo. Ela fica neste aparelho.</p>
<input id="mobileToken" type="password" autocomplete="off" required style="width:100%;padding:10px;margin:12px 0" aria-label="Token SPTrans">
<button type="submit" class="btn">Salvar e testar</button>
<button type="button" class="btn ghost" onclick="this.closest('dialog').close()">Fechar</button>
<p id="mobileStatus" role="status"></p></form>
<hr><section aria-label="Aparência"><h3>Aparência</h3><label for="appearanceMode">Tema do mapa e do aplicativo</label><select id="appearanceMode" class="appearance-select"><option value="auto">Automático · 18h às 6h</option><option value="light">Sempre claro</option><option value="dark">Sempre escuro</option></select><p id="appearanceStatus" role="status"></p></section>
<hr><section aria-label="Atualizações"><p id="updateVersion">Versão do aplicativo</p><p id="updateStatus" role="status"></p>
<button type="button" id="checkUpdate" class="btn ghost">Verificar atualizações</button>
<button type="button" id="applyUpdate" class="btn" hidden>Atualizar agora</button>
<div id="updateProgress" class="update-progress" hidden><div class="update-progress-head"><span id="updateProgressStage" role="status"></span><span id="updateProgressAmount"></span></div><progress id="updateProgressBar" max="100" aria-label="Progresso da atualização"></progress><small>Mantenha o aplicativo aberto.</small></div>
</section></dialog>
<dialog id="tripPlanner" class="trip-dialog" aria-label="Planejar trajeto">
<div class="trip-head"><h2>Planejar trajeto</h2><button type="button" class="icon-btn" onclick="this.closest('dialog').close()" aria-label="Fechar">×</button></div>
<form id="tripForm">
<div class="trip-form-head"><label for="originAddress">De</label><button id="tripSwap" type="button" class="text-btn" aria-label="Inverter origem e destino">⇅ Inverter</button></div><div class="trip-input"><input id="originAddress" placeholder="Endereço de origem" autocomplete="off" required><button type="button" id="originFind" class="btn ghost small">Buscar</button></div>
<div class="trip-actions"><button type="button" id="tripGps" class="btn ghost small">Minha localização</button><button type="button" id="showOriginMap" class="text-btn" hidden>Ver origem no mapa</button></div><div id="originChoices"></div>
<label for="destAddress">Para</label><div class="trip-input"><input id="destAddress" placeholder="Endereço de destino" autocomplete="off" required><button type="button" id="destFind" class="btn ghost small">Buscar</button></div><div id="destChoices"></div><button type="button" id="showDestMap" class="text-btn" hidden>Ver destino no mapa</button>
<button type="submit" id="tripCalculate" class="btn full">Buscar melhor trajeto</button>
<details><summary>Serviço de endereços</summary><label for="geoKey">Chave Geoapify</label><input id="geoKey" type="password" autocomplete="off" placeholder="Chave ou URL da API"><button id="geoTest" type="button" class="btn ghost small">Testar conexão</button><p id="geoStatus" class="muted" role="status"></p><p class="muted">Os endereços consultados são enviados ao Geoapify.</p></details><small class="geo-credit">Endereços: <a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></small>
</form><div id="journeyControls" class="journey-controls" hidden><div class="journey-controls-head"><h2>Transporte público</h2><button id="journeyRefresh" type="button" class="text-btn">↻ Atualizar</button></div><div class="journey-filter"><span id="journeyCount"></span><label class="sr-only" for="journeySort">Ordenar trajetos</label><select id="journeySort"><option value="fastest">Mais rápido</option><option value="walk">Menos caminhada</option><option value="transfers">Menos baldeações</option></select></div></div><p id="tripMessage" role="status" class="muted"></p><div id="tripResults"></div>
</dialog>
<div id="updateBanner" hidden role="status" style="position:fixed;bottom:calc(12px + env(safe-area-inset-bottom));left:12px;right:12px;z-index:3000;background:#163c6a;color:white;padding:12px;border-radius:12px;box-shadow:0 4px 15px #0003"><span id="updateBannerText"></span> <button type="button" id="openUpdate" class="btn ghost small">Ver atualização</button></div></body>''')
html=html.replace('<button id="near"','<button type="button" class="btn ghost" data-trip-planner>Planejar trajeto</button> <button id="near"',1)
html=html.replace('<footer class="landing-foot">','<button class="btn ghost" data-mobile-settings style="align-self:center;margin:8px">Configurar SPTrans</button><footer class="landing-foot">')
html=html.replace('<span id="health">','<span id="health">')
html=html.replace('<div class="quick">','<div class="quick"><button type="button" class="btn ghost small" data-mobile-settings>Configurar SPTrans</button><button type="button" class="btn ghost small" data-trip-planner>De → Para</button>',1)
p.write_text(redesign_html(html),encoding='utf-8')
shutil.copyfile(MOBILE/'src/redesign.css',WWW/'redesign.css')
p=WWW/'app.js'
app=p.read_text(encoding='utf-8')
def replace(old,new):
    global app
    if old not in app: raise RuntimeError('Frontend incompatível: '+old[:80])
    app=app.replace(old,new,1)
replace('const api = async (path, params = {}) => {','const api = async (path, params = {}) => {\n  if(window.BSO_MOBILE) return window.BSO_MOBILE.api(path,params);')
replace('if (!navigator.geolocation)', 'if (!window.BSO_MOBILE && !navigator.geolocation)')
replace('navigator.geolocation.getCurrentPosition(p => {','(window.BSO_MOBILE ? window.BSO_MOBILE.locate : navigator.geolocation.getCurrentPosition.bind(navigator.geolocation))(p => {')
replace("    notice('Localização encontrada.');\n  }, () => {\n    notice('Localização não autorizada. Navegue pelo mapa manualmente.', 'warn');", "    const approximate=p.coords.accuracy>150;\n    notice(approximate?'Localização aproximada · precisão de '+Math.round(p.coords.accuracy)+' m. Confira os pontos.':'Localização encontrada.',approximate?'warn':'info');\n  }, e => {\n    notice(window.BSO_MOBILE?.locationMessage(e)||'Não foi possível obter a localização.', 'warn');")
replace("  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {","  if(window.BSO_MOBILE?.attachMap)window.BSO_MOBILE.attachMap(map,L);\n  else L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {")
replace("if ('serviceWorker' in navigator && window.isSecureContext)", "if (!window.BSO_MOBILE && 'serviceWorker' in navigator && window.isSecureContext)")
app += '''
let journeyBounds=null,journeyRenderer=null,journeyDrawSeq=0;
window.BSO_CLEAR_TRIP = () => {
  ++journeyDrawSeq;journeyBounds=null;
  routeLayer?.clearLayers();
  if(journeyRenderer&&map?.hasLayer(journeyRenderer))map.removeLayer(journeyRenderer);
  journeyRenderer=null;
};
window.BSO_RESIZE_TRIP = (fit=false) => {
  if(!map||!document.getElementById('explore').classList.contains('show-route'))return;
  const size=map.getContainer();
  if(size.clientWidth<1||size.clientHeight<60)return;
  map.invalidateSize({pan:false,debounceMoveend:true});
  if(fit&&journeyBounds?.isValid())map.fitBounds(journeyBounds,{padding:[18,18],animate:false,maxZoom:17});
};
window.BSO_SHOW_TRIP = async (plan,alternatives=[],onSelect) => {
  window.BSO_PANE('trip',true);start();
  if(!map)throw Error('Mapa indisponível');
  window.BSO_CLEAR_TRIP();
  const seq=journeyDrawSeq;
  resetView();
  if(typeof map.setBearing==='function')map.setBearing(0);
  map.touchRotate?.disable();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(seq!==journeyDrawSeq||!$('explore').classList.contains('show-route'))return false;
  try{
    map.invalidateSize({pan:false,debounceMoveend:true});
    const drawn=window.BSO_MOBILE.drawJourney(L,map,routeLayer,plan,alternatives,onSelect);
    journeyBounds=drawn.bounds;journeyRenderer=drawn.renderer;
    window.BSO_RESIZE_TRIP(true);
    notice('Trajeto estimado · '+(plan.legs.some(l=>l.approximate)?'trechos aproximados · ':'')+'caminhada em linha reta');
    return true;
  }catch(e){console.error('BSO journey render',e);notice('Não foi possível desenhar o trajeto. Selecione novamente.', 'warn');throw e;}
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
