import test from 'node:test';
import assert from 'node:assert/strict';
import {legPoints} from '../src/journey-map.js';
test('uses valid route geometry',()=>{assert.deepEqual(legPoints({points:[[-23.5,-46.6],null,[-23.6,-46.7]]}),[[-23.5,-46.6],[-23.6,-46.7]]);});
test('falls back to stops and then boarding and alighting',()=>{
 const from={lat:-23.5,lon:-46.6},to={lat:-23.6,lon:-46.7};
 assert.deepEqual(legPoints({points:[],stops:[from,to]}),[[-23.5,-46.6],[-23.6,-46.7]]);
 assert.deepEqual(legPoints({points:[[200,0]],from,to}),[[-23.5,-46.6],[-23.6,-46.7]]);
});
