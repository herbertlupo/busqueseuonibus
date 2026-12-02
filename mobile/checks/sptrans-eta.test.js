import test from 'node:test';import assert from 'node:assert/strict';
import {sptransEstimates,recordSptransFleet} from '../src/sptrans-eta.js';
import {makeLive} from '../src/live.js';
const now=Date.parse('2026-12-02T19:54:00Z'),id='1234567';
const c={lines:{L:{code:'477P-10'}},stops:{[id]:{lat:-23.5,lon:-46.59}},byStop:{[id]:[['T']]},trips:{T:['L','Ipiranga','0','S']},shapes:{S:[[-23.5,-46.62],[-23.5,-46.59],[-23.5,-46.58]]}};
const v={p:51145,py:-23.5,px:-46.61,ta:new Date(now-80000).toISOString()};
const group={c:'477P-10',cl:123,sl:2,lt0:'IPIRANGA',lt1:'RIO PEQUENO',vs:[v]};
test('GPS fallback produces an estimate on the first fix, even if stationary, and preserves the official direction',()=>{
 const rows=sptransEstimates(c,id,[group],new Map(),now);assert.equal(rows.length,1);assert.equal(rows[0].prefix,'51145');assert.equal(rows[0].direction,2);assert.equal(rows[0].gtfsDirection,'0');assert.ok(Date.parse(rows[0].etaAt)>now);
});
test('opposite direction, passed stop, stale GPS and duplicate official prediction are rejected',()=>{
 for(const g of [{...group,lt0:'RIO PEQUENO',lt1:'IPIRANGA'},{...group,vs:[{...v,px:-46.588}]},{...group,vs:[{...v,ta:new Date(now-151000).toISOString()}]}])assert.equal(sptransEstimates(c,id,[g],new Map(),now).length,0);
 assert.equal(sptransEstimates(c,id,[group],new Map(),now,[{code:'477P-10',prefix:'51145'}]).length,0);
});
test('distinct GPS fixes improve speed estimate and identical fixes do not overwrite history',()=>{
 const latest=new Map(),previous=new Map(),older={...group,vs:[{...v,px:-46.612,ta:new Date(now-110000).toISOString()}]};
 recordSptransFleet([older],latest,previous);recordSptransFleet([group],latest,previous);recordSptransFleet([group],latest,previous);
 assert.equal(previous.size,1);assert.equal(sptransEstimates(c,id,[group],previous,now)[0].observedSpeed,true);
});
test('no official stop prediction still returns GPS estimate',async()=>{
 const live=makeLive({async request(o){if(o.url.includes('/Login/'))return {status:200,data:true};if(o.url.endsWith('/Posicao'))return {status:200,data:{l:[group]}};return {status:200,data:{hr:'16:54'}};}},async()=> 'test',async()=>c,()=>now);
 const result=await live.api('/stops/'+id+'/arrivals');assert.equal(result.status,'ONLINE');assert.equal(result.arrivals[0].estimated,true);
});
