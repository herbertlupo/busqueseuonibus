import test from 'node:test';
import assert from 'node:assert/strict';
import {withDeadline,locationMessage} from '../src/location.js';
test('hung native request has JS timeout',async()=>{await assert.rejects(withDeadline(new Promise(()=>{}),10),e=>e.code==='BSO_GPS_TIMEOUT');});
test('successful native request resolves',async()=>{assert.equal(await withDeadline(Promise.resolve(42),50),42);});
test('map failure distinguished from permissions',()=>assert.match(locationMessage({code:'BSO_MAP_RENDER'}),/obtida/));
