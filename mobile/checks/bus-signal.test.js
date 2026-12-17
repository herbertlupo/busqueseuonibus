import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const source=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
const realtime=readFileSync(new URL('../../src/main/resources/static/realtime.js',import.meta.url),'utf8');
const context=vm.createContext({});vm.runInContext(realtime,context);
vm.runInContext(source.slice(source.indexOf('function busSignalInfo('),source.indexOf('function signalSvg(')),context);
test('restore provider-specific GPS signal thresholds independently of polling',()=>{
 const now=Date.parse('2026-12-01T03:00:00Z');
 const state=(seconds,provider)=>context.busSignalInfo(new Date(now-seconds*1000).toISOString(),now,false,provider).state;
 for(const [provider,green,yellow] of [['ARTESP',45,90],['SPTrans',90,180]]) {
 assert.equal(state(green,provider),'ok');assert.equal(state(green+1,provider),'warn');assert.equal(state(yellow,provider),'warn');assert.equal(state(yellow+1,provider),'bad');
 }
 assert.equal(context.busSignalInfo('',now,false,'ARTESP').state,'bad');
 assert.match(source,/setInterval\(refreshRegional,5000\)/);
});

test('vehicle popup retains only line, destination and GPS freshness for both networks',()=>{
 const popup=vm.createContext({esc:s=>String(s),ageLabel:s=>s+' s atrás'});
 vm.runInContext(source.slice(source.indexOf('function vehiclePopup('),source.indexOf('\n}',source.indexOf('function vehiclePopup('))+2),popup);
 for(const v of [{source:'ARTESP',provider:'EMTU_NOXXONSAT'},{source:'ARTESP'},{source:'SPTrans'}]){
  const html=popup.vehiclePopup({...v,line:'380',destination:'Jardim Guacuri',prefix:'12345',capturedAt:'2026-12-03T14:48:00Z'},{label:'Atualizado',age:10});
  assert.match(html,/>Atualizado · 10 s atrás</);
  assert.match(html,/380/);assert.match(html,/Jardim Guacuri/);
  assert.doesNotMatch(html,/GPS do veículo:|Prefixo|12345|Fonte:|ccm\.artesp|2026-12-03/);
 }
});
