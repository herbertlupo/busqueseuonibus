import test from 'node:test';
import assert from 'node:assert/strict';
import {autoConnect,DEFAULT_TOMTOM_KEY,reason} from '../src/traffic-key.js';
import {tomtom} from '../src/traffic-ui.js';
function setup(status){
 const indicator={};
 let calls=0;
 const http={request:async r=>{
  calls++;
  assert.ok(r.headers['TomTom-Api-Key']===DEFAULT_TOMTOM_KEY);
  assert.ok(r.headers['TomTom-Api-Key'].length>0);
  assert.equal(r.headers['Accept-Language'],'en-GB');
  return {status,data:{incidents:[]}};
 }};
 const service=autoConnect((key,legs)=>tomtom(http,key,legs),indicator);
 return {service,indicator,count:()=>calls};
}
test('automatically connects on first install without stored credentials or user input',async()=>{
 const {service,indicator,count}=setup(200);await service.start();
 assert.equal(indicator.textContent,'TomTom · Conectada');
 assert.equal(count(),1);
 assert.equal(indicator.onclick,undefined);
});
for(const code of [401,403,406,429,503])test('explains '+code,async()=>{
 const {service,indicator}=setup(code);await service.start();
 assert.ok(indicator.textContent.includes('Desconectada'));
 assert.ok(indicator.textContent.includes(String(code)));
});
test('automatically reconnects without input and throttles repeated checks',async()=>{
 const indicator={};let calls=0,now=1000000;
 const service=autoConnect(async()=>{
  if(++calls===1)throw Error('network');
  return [];
 },indicator,()=>now);
 await service.start();assert.match(indicator.textContent,/Desconectada/);
 await service.recheck();assert.equal(calls,1);
 await service.recheck(true);assert.equal(indicator.textContent,'TomTom · Conectada');
 now+=300000;await service.recheck();assert.equal(calls,3);
 assert.ok(!reason(new Error('private')).includes('private'));
});

test('transient outage after success is unstable, then retries automatically after 30 seconds',async()=>{
 const indicator={};let now=1000000,calls=0,online=true;
 const service=autoConnect(async()=>{calls++;if(!online)throw Object.assign(Error('service'),{status:503});return [];},indicator,()=>now);
 await service.start();assert.equal(indicator.textContent,'TomTom · Conectada');
 online=false;await assert.rejects(service.report([]));assert.match(indicator.textContent,/Instável.*503/);
 now+=29999;await service.recheck();assert.equal(calls,2);
 now+=1;online=true;await service.recheck();assert.equal(calls,3);assert.equal(indicator.textContent,'TomTom · Conectada');
});
test('HTTP 429 honors Retry-After for route changes and forced refreshes',async()=>{
 const indicator={};let now=1000000,calls=0;
 const service=autoConnect(async()=>{if(++calls===1)throw Object.assign(Error('quota'),{status:429,retryAfter:'900'});return [];},indicator,()=>now);
 await service.start();assert.match(indicator.textContent,/429/);
 await assert.rejects(service.report([]),{status:429});await service.recheck(true);assert.equal(calls,1);
 now+=899999;await service.recheck(true);assert.equal(calls,1);
 now+=1;await service.recheck();assert.equal(calls,2);assert.equal(indicator.textContent,'TomTom · Conectada');
});
