import test from 'node:test';
import assert from 'node:assert/strict';
import {trafficKeyStore} from '../src/traffic-key.js';
import {tomtom} from '../src/traffic-ui.js';

function create(status){
 let value='previous';
 const preferences={get:async()=>({value}),set:async data=>{value=data.value;},remove:async()=>{value=null;}};
 const http={request:async()=>({status,data:{incidents:[]}})};
 return ()=>trafficKeyStore(preferences,(key,legs)=>tomtom(http,key,legs));
}
test('persists validated key, including responses with no incidents, then removes it',async()=>{
 const open=create(200),a=open(),b=open();
 await a.save(' sample ');
 await b.load();assert.equal(b.value(),'sample');
 await b.remove();await a.load();assert.equal(a.value(),'');
});
for(const code of [401,403,429,500])test('HTTP '+code+' keeps existing key',async()=>{
 const open=create(code),a=open(),b=open();
 await a.load();await assert.rejects(a.save('sample'));
 assert.equal(a.value(),'previous');await b.load();assert.equal(b.value(),'previous');
});
test('invalid payload cannot activate key',async()=>{
 const store=trafficKeyStore({set:async()=>assert.fail()},(k,l)=>tomtom({request:async()=>({status:200,data:'{}'})},k,l));
 await assert.rejects(store.save('sample'));assert.equal(store.value(),'');
});
