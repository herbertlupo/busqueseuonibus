import pathlib, shutil, re
from catalog import generate
ROOT=pathlib.Path(__file__).resolve().parents[2]
MOBILE=ROOT/'mobile'
WWW=MOBILE/'www'
STATIC=ROOT/'src/main/resources/static'
if WWW.exists(): shutil.rmtree(WWW)
shutil.copytree(STATIC,WWW)
generate(ROOT/'data/gtfs.zip',WWW/'catalog.json')
leaflet=MOBILE/'node_modules/leaflet/dist'
shutil.copytree(leaflet,WWW/'vendor/leaflet')
p=WWW/'index.html'
html=p.read_text(encoding='utf-8')
html=re.sub(r'<link[^>]*href="https://unpkg.com/leaflet[^>]*>', '<link rel="stylesheet" href="/vendor/leaflet/leaflet.css">',html)
html=re.sub(r'<script[^>]*src="https://unpkg.com/leaflet[^>]*></script>', '<script defer src="/vendor/leaflet/leaflet.js"></script>',html)
html=html.replace('<script defer src="/app.js"></script>','<script defer src="/mobile.js"></script>\n  <script defer src="/app.js"></script>')
html=html.replace('</body>','''<dialog id="mobileSettings" style="max-width:90vw;border:1px solid #cbd5e1;border-radius:16px;padding:20px;color:#163c6a">
<form id="mobileTokenForm"><h2>Configurar SPTrans</h2><p>Informe a chave Olho Vivo. Ela fica neste aparelho.</p>
<input id="mobileToken" type="password" autocomplete="off" required style="width:100%;padding:10px;margin:12px 0" aria-label="Token SPTrans">
<button type="submit" class="btn">Salvar e testar</button>
<button type="button" class="btn ghost" onclick="this.closest('dialog').close()">Fechar</button>
<p id="mobileStatus" role="status"></p></form></dialog></body>''')
html=html.replace('<footer class="landing-foot">','<button class="btn ghost" data-mobile-settings style="align-self:center;margin:8px">Configurar SPTrans</button><footer class="landing-foot">')
html=html.replace('<span id="health">','<span id="health">')
html=html.replace('<div class="quick">','<div class="quick"><button type="button" class="btn ghost small" data-mobile-settings>Configurar SPTrans</button>',1)
p.write_text(html,encoding='utf-8')
p=WWW/'app.js'
app=p.read_text(encoding='utf-8')
def replace(old,new):
    global app
    if old not in app: raise RuntimeError('Frontend incompatível: '+old[:80])
    app=app.replace(old,new,1)
replace('const api = async (path, params = {}) => {','const api = async (path, params = {}) => {\n  if(window.BSO_MOBILE) return window.BSO_MOBILE.api(path,params);')
replace('if (!navigator.geolocation)', 'if (!window.BSO_MOBILE && !navigator.geolocation)')
replace('navigator.geolocation.getCurrentPosition(p => {','(window.BSO_MOBILE ? window.BSO_MOBILE.locate : navigator.geolocation.getCurrentPosition.bind(navigator.geolocation))(p => {')
replace("if ('serviceWorker' in navigator && window.isSecureContext)", "if (!window.BSO_MOBILE && 'serviceWorker' in navigator && window.isSecureContext)")
p.write_text(app,encoding='utf-8')
print('Frontend mobile preparado.')
