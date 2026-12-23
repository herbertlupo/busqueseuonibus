import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocator,locationMessage} from '../src/location.js';
const pos={coords:{latitude:-23.5,longitude:-46.6,accuracy:30}};
test('already granted location does not request permissions again',async()=>{
 const fn=createLocator({checkPermissions:async()=>({location:'granted'}),requestPermissions:async()=>{throw Error('unexpected prompt')},getCurrentPosition:async o=>{assert.equal(o.enableHighAccuracy,true);return pos;}});
 assert.equal(await fn(),pos);
});
test('coarse permission works and timeout retries with balanced accuracy',async()=>{
 let n=0;
 const fn=createLocator({checkPermissions:async()=>({coarseLocation:'granted'}),getCurrentPosition:async o=>{assert.equal(o.enableHighAccuracy,false);if(++n===1)throw {code:'OS-PLUG-GLOC-0010'};return pos;}});
 assert.equal(await fn(),pos);assert.equal(n,2);
});
test('denied location never retries GPS',async()=>{
 const fn=createLocator({checkPermissions:async()=>({location:'denied'}),requestPermissions:async()=>({location:'denied'}),getCurrentPosition:async()=>{throw Error('unexpected GPS');}});
 await assert.rejects(fn(),e=>e.code==='OS-PLUG-GLOC-0003');
});
test('messages distinguish timeout and disabled GPS from permission denial',()=>{
 assert.match(locationMessage({code:'OS-PLUG-GLOC-0010'}),/demorou/);
 assert.match(locationMessage({code:'OS-PLUG-GLOC-0007'}),/desativada/);
 assert.match(locationMessage({code:'OS-PLUG-GLOC-0003'}),/negada/);
});
