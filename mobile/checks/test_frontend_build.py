import pathlib
import re
import shutil
import sys
import tempfile
import unittest
from html.parser import HTMLParser

MOBILE = pathlib.Path(__file__).resolve().parents[1]
STATIC = MOBILE.parent / 'src/main/resources/static'
sys.path.insert(0, str(MOBILE / 'scripts'))
from redesign import redesign_html, redesign_app

class Sections(HTMLParser):
    def __init__(self):
        super().__init__()
        self.sections = []
        self.parents = {}
    def handle_starttag(self, tag, attrs):
        if tag == 'section':
            ident = dict(attrs).get('id')
            if ident:
                self.parents[ident] = tuple(self.sections)
            self.sections.append(ident)
    def handle_endtag(self, tag):
        if tag == 'section' and self.sections:
            self.sections.pop()

class FrontendBuildTest(unittest.TestCase):
    def test_generate_actual_mobile_frontend(self):
        source = (MOBILE / 'scripts/prepare.py').read_text(encoding='utf-8')
        start = source.index("p=WWW/'index.html'")
        end = source.index("with (WWW/'style.css').open")
        with tempfile.TemporaryDirectory() as tmp:
            www = pathlib.Path(tmp)
            for name in ('index.html', 'app.js'):
                shutil.copyfile(STATIC / name, www / name)
            env = dict(WWW=www, MOBILE=MOBILE, re=re, shutil=shutil,
                       redesign_html=redesign_html, redesign_app=redesign_app)
            exec(compile(source[start:end], 'prepare-frontend', 'exec'), env)
            html = (www / 'index.html').read_text(encoding='utf-8')
            app = (www / 'app.js').read_text(encoding='utf-8')
            sections = Sections()
            sections.feed(html)
            self.assertIn('arrivalPane', sections.parents['detail'])
            self.assertNotIn('arrivalPane', sections.parents['favoritePane'])
            self.assertNotIn('arrivalPane', sections.parents['tripPlanner'])
            self.assertIn('id="clearFavoriteRecords"', html)
            self.assertIn('id="updatePrompt"', html)
            self.assertNotIn('id="activeTripDialog"', html)
            self.assertIn('id="tripInlineStops"', html)
            self.assertIn('id="activeTripLine"', html)
            self.assertIn('id="activeTripRemaining"', html)
            self.assertIn('BSO_RESIZE_TRIP_MAP', app)
            self.assertIn('id="walkingNav"', html)
            self.assertIn('touchRotate:true', app)
            self.assertLess(html.index('/vendor/leaflet/leaflet.js'), html.index('/vendor/leaflet/leaflet-rotate.js'))
            self.assertLess(html.index('/vendor/leaflet/leaflet-rotate.js'), html.index('/mobile.js'))
            self.assertIn("dragstart zoomstart rotatestart autopanstart", app)
            self.assertNotIn('id="tripInlineGps"', html)
            self.assertIn('id="closeTripStops"', html)
            self.assertIn('aria-controls="tripInlineProgress" aria-expanded="false"', html)
            self.assertNotIn('tripPlanner', sections.parents['tripInlineProgress'])
            self.assertIn('id="cancelTrip"', html)
            self.assertIn('BSO_IS_ACTIVE_JOURNEY_MAP', app)
            self.assertIn('id="updateVersion"', html)
            self.assertNotIn('Escolha um ponto no mapa', html)
            self.assertNotIn('Selecione um endereço nas sugestões ou use sua localização.', html)
            self.assertNotIn('lupotec-watermark.webp', html)
            self.assertIn('clearFavoriteRecords()', app)
            self.assertIn('setInterval(refreshRegional,5000)', app)
            self.assertNotIn('Olho Vivo', app)
            self.assertIn('window.BSO_OPEN_JOURNEY_STOP=stop=>', app)
            self.assertIn('toggleFavoriteStop(point)', app)
            self.assertIn('point.id.startsWith(\'artesp:\')?{allLines:true}', app)
            self.assertIn('chooseLine(l,false,l.boardingStop||d.stop)', app)
            self.assertIn('if(focus)fit=false', app)
            self.assertIn('map.setView([focusStop.lat,focusStop.lon],17', app)

if __name__ == '__main__':
    unittest.main()
