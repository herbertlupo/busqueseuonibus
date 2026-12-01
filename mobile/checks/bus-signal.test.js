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
