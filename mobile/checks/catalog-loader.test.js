import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {decodeCatalog,fetchCatalog} from '../src/catalog-loader.js';
const sample={lines:{a:{id:'a'}},stops:{b:{name:'São Paulo',lat:-23.5,lon:-46.6}},byStop:{b:[['t',0,1,0]]},trips:{t:['a','Centro','0','s','weekday']},frequencies:{t:[[0,86400,600]]},shapes:{s:[[-23.5,-46.6],[-23.6,-46.7]]}};
test('catalog gzip preserves all data',async()=>{
 const response=new Response(gzipSync(JSON.stringify(sample)));
 assert.deepEqual(await decodeCatalog(response),sample);
});
test('loads compressed catalog without persistent fetch cache',async()=>{
 const data=await fetchCatalog(async(path,options)=>{assert.equal(path,'./catalog.bin');assert.equal(options.cache,'no-store');return new Response(gzipSync(JSON.stringify(sample)));});
 assert.deepEqual(data,sample);
});
test('rejects invalid or unavailable catalogs',async()=>{
 await assert.rejects(()=>decodeCatalog(new Response('not gzip')));
 await assert.rejects(()=>decodeCatalog(new Response(null,{status:404})));
 await assert.rejects(()=>decodeCatalog(new Response(gzipSync('{}'))));
});
