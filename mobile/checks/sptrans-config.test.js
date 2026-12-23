import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_SPTRANS_TOKEN,resolveSptransToken} from '../src/sptrans-config.js';
test('SPTrans default and saved override',()=>{
 assert.match(DEFAULT_SPTRANS_TOKEN,/^[a-f0-9]{64}$/);
 assert.equal(resolveSptransToken(null),DEFAULT_SPTRANS_TOKEN);
 assert.equal(resolveSptransToken('  '),DEFAULT_SPTRANS_TOKEN);
 assert.equal(resolveSptransToken(' saved-token '),'saved-token');
});
