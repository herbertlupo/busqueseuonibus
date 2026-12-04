import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lockSettings} from '../src/update-ui.js';
test('OTA no longer requires removed SPTrans form; settings restore original state',()=>{
 const src=readFileSync(new URL('../src/updater.js',import.meta.url),'utf8');
 assert.doesNotMatch(src,/mobileTokenForm|mobileToken/);
 assert.match(src,/lockSettings\(el\('mobileSettings'\)\)/);
 const controls=[{disabled:false},{disabled:true},{disabled:false}];
 const restore=lockSettings({querySelectorAll(){return controls;}});
 assert.deepEqual(controls.map(c=>c.disabled),[true,true,true]);
 restore();
 assert.deepEqual(controls.map(c=>c.disabled),[false,true,false]);
});

test('OTA: manual and automatic checks both show persistent verified update notice',()=>{
 const src=readFileSync(new URL('../src/updater.js',import.meta.url),'utf8');
 assert.match(src,/\n   banner\('Nova atualização disponível'\);/);
 assert.doesNotMatch(src,/if\(!manual\)banner/);
 assert.match(src,/el\('openUpdate'\)\.onclick=\(\)=>showPrompt\(true\)/);assert.match(src,/promptApply\.onclick=applyUpdate/);assert.match(src,/prompt\.showModal\(\)/);
 assert.match(src,/nextCheck=Date\.now\(\)\+60000/);
 assert.match(src,/setInterval\(checkWhenDue,15000\)/);
 const css=readFileSync(new URL('../src/redesign.css',import.meta.url),'utf8');
 assert.match(css,/\.update-banner\[hidden\]\{display:none!important\}/);
});

test('EMTU ativo sem opção de teste; versão pública não altera sequência OTA',()=>{
 const bridge=readFileSync(new URL('../src/bridge.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../scripts/prepare.py',import.meta.url),'utf8');
 const src=readFileSync(new URL('../src/updater.js',import.meta.url),'utf8');
 assert.match(bridge,/positionsUrl\|\|publicPositions/);assert.doesNotMatch(bridge,/regionalGpsToggle|artesp-gps-test/);assert.doesNotMatch(html,/regionalGpsToggle/);assert.doesNotMatch(html,/<section aria-label="GPS ARTESP">/);
 assert.match(src,/el\('updateVersion'\)\.textContent='Versão '\+build\.version/);assert.match(src,/validateManifest\(m,build\)/);
});

test('no footer, branded about section and automatic update popup',()=>{
 const redesign=readFileSync(new URL('../scripts/redesign.py',import.meta.url),'utf8');
 const html=readFileSync(new URL('../scripts/prepare.py',import.meta.url),'utf8');
 assert.doesNotMatch(redesign,/footerVersion|class="app-foot"/);assert.match(html,/class="about-app"/);assert.doesNotMatch(html,/lupotec-watermark\.webp/);assert.match(html,/Desenvolvido por LupoTec/);assert.match(html,/id="updatePrompt"/);
});

test('update notices defer during active navigation and permanent end button stays outside the stop sheet',()=>{
 const src=readFileSync(new URL('../src/updater.js',import.meta.url),'utf8');
 const tracking=readFileSync(new URL('../src/trip-tracking.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../scripts/prepare.py',import.meta.url),'utf8');
 const css=readFileSync(new URL('../src/redesign.css',import.meta.url),'utf8');
 assert.match(src,/if\(await nativeTripActive\(\)\|\|tripVisible\(\)/);
 assert.match(src,/if\(prompt.open&&!installing\)prompt.close\(\)/);
 assert.match(src,/if\(tripVisible\(\)\|\|await nativeTripActive\(\)\)/);
 const sheet=html.slice(html.indexOf('id="tripInlineProgress"'),html.indexOf('id="activeTripFooter"'));
 assert.doesNotMatch(sheet,/id="cancelTrip"/);
 assert.match(html,/id="activeTripFooter"[\s\S]*?id="cancelTrip"[^>]*>Encerrar/);
 assert.match(tracking,/footer.hidden=!active/);
 assert.match(tracking,/await Trip.cancel\(\)/);
 assert.match(css,/body\.bso-trip-active #updateBanner\{display:none!important\}/);
});
