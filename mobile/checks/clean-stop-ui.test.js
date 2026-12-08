import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../../src/main/resources/static/index.html',import.meta.url),'utf8');
test('no placeholder detail or unverified nearby forecast warning',()=>{
 assert.doesNotMatch(app+html,/Escolha um ponto no mapa|Toque em uma parada|Ponto sem previsão oficial confirmada/);
 const c=vm.createContext({});
 vm.runInContext(readFileSync(new URL('../../src/main/resources/static/realtime.js',import.meta.url),'utf8'),c);
 vm.runInContext(app.slice(app.indexOf('function nearbyArrivalHtml('),app.indexOf('async function refreshNearbyArrivals(')),c);
 assert.equal(c.nearbyArrivalHtml({status:'NO_VERIFIED_STOP',arrivals:[]}), '');
 assert.match(app,/panel\.hidden=true;return;/);
});

test('stop details display the address without internal ID or reference description',()=>{
 const catalog=app.slice(app.indexOf('async function showStop(id)'),app.indexOf("    $('closeStop').onclick"));
 const official=app.slice(app.indexOf('function showOfficial(s)'),app.indexOf("  $('closeOfficial').onclick"));
 for(const [section,close] of [[catalog,'closeStop'],[official,'closeOfficial']]){
   assert.match(section,/stop-detail-heading/);assert.match(section,/class="stop-name"/);assert.match(section,new RegExp('id="'+close+'"'));assert.doesNotMatch(section,/panel-title">Ponto|esc\((?:d\.stop|s)\.description\)/);
 }
 assert.doesNotMatch(app,/Referência \$\{esc\(data\.reference\)\}/);
 assert.match(app,/arrivalTimestamp\(v\.reference\?\?data\.reference,v\.time,v\.referenceAt\?\?referenceAt\)/);
});

test('arrival cards omit the GPS age legend while retaining signal indicators',()=>{
 assert.doesNotMatch(app,/Até 90 s|91–180 s|Acima de 180 s|class="eta-legend"/);
 assert.match(app,/signalSvg\(state\)/);
});
