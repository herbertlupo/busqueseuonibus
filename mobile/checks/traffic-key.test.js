import test from 'node:test';
import assert from 'node:assert/strict';
import {autoConnect,unlock,reason} from '../src/traffic-key.js';
import {tomtom} from '../src/traffic-ui.js';
function setup(status,value='saved'){
 const indicator={};
 const prefs={get:async({key})=>({value:key.includes('activation')?null:value})};
 const http={request:async()=>({status,data:{incidents:[]}})};
 const service=autoConnect(prefs,(key,legs)=>tomtom(http,key,legs),()=>false,indicator);
 return {service,indicator};
}
test('automatically connects even when no incidents are present',async()=>{
 const {service,indicator}=setup(200);await service.start();
 assert.equal(indicator.textContent,'TomTom · Conectada');
});
for(const code of [401,403,406,429,503])test('explains '+code,async()=>{
 const {service,indicator}=setup(code);await service.start();
 assert.ok(indicator.textContent.includes('Desconectada'));
 assert.ok(indicator.textContent.includes(String(code)));
});
test('locked installation never sends a request',async()=>{
 const {service,indicator}=setup(200,'');await service.start();
 assert.equal(service.enabled(),false);assert.match(indicator.textContent,/ativar/);
 await assert.rejects(unlock('incorrect'));
 assert.ok(!reason(new Error('private')).includes('private'));
});
