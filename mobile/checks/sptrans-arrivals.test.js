import test from 'node:test';import assert from 'node:assert/strict';
import {makeLive} from '../src/live.js';
import {gpsArrivals,officialRows} from '../src/sptrans-arrivals.js';
const now=Date.parse('2026-12-03T20:12:00Z'),id='123';
const c={stops:{[id]:{lat:-23.5,lon:-46.59}},byStop:{[id]:[['T',300]]},trips:{T:['L','Jardim Selma','0','S']},lines:{L:{code:'5106-21'}},shapes:{S:[[-23.5,-46.62],[-23.5,-46.59],[-23.5,-46.58]]}};
const v={p:12345,py:-23.5,px:-46.60,ta:new Date(now-30000).toISOString()},group={c:'5106-21',cl:321,sl:2,lt0:'JD. SELMA',vs:[v]};
test('recover official line prediction even when general stop endpoint returns no stop',async()=>{
 const calls=[];const live=makeLive({async request(o){calls.push(o.url);if(o.method==='POST')return {status:200,data:true};if(o.url.endsWith('/Posicao'))return {status:200,data:{hr:'17:12',l:[group]}};if(o.url.includes('/Previsao/Linha?'))return {status:200,data:{hr:'17:12',ps:[{cp:123,py:-23.5,px:-46.59,vs:[{...v,t:'17:18'}]}]}};return {status:200,data:{hr:'17:12',p:null}};}},async()=> 'fake',async()=>c,()=>now,{sleep:async()=>{}});
 const result=await live.api('/stops/123/arrivals',{recover:true});assert.equal(result.arrivals.length,1);assert.equal(result.arrivals[0].time,'17:18');assert.equal(result.arrivals[0].estimated,undefined);assert.ok(calls.some(x=>x.includes('/Previsao/Linha?')));
});
test('missing official prediction yields labeled GPS estimate; reject opposite, passed, stale and off-route positions',()=>{
 const rows=gpsArrivals(c,id,[group],new Map(),now);assert.equal(rows.length,1);assert.equal(rows[0].estimated,true);assert.equal(rows[0].gtfsDirection,'0');assert.equal(rows[0].direction,2);
 for(const g of [{...group,lt0:'Terminal Santo Amaro'},{...group,vs:[{...v,px:-46.588}]},{...group,vs:[{...v,py:-23.51}]},{...group,vs:[{...v,ta:new Date(now-151000).toISOString()}]}])assert.equal(gpsArrivals(c,id,[g],new Map(),now).length,0);
 assert.equal(gpsArrivals(c,id,[group],new Map(),now,rows).length,0);
});
test('wrong stop code or far coordinates are not accepted as official predictions',()=>{
 const root={hr:'17:12',ps:[{cp:124,py:-23.5,px:-46.59,vs:[{...v,t:'17:18'}]}]};
 assert.equal(officialRows(root,id,c.stops[id],new Set(['5106-21']),group).length,0);
 root.ps[0].cp=123;root.ps[0].py=-23.6;assert.equal(officialRows(root,id,c.stops[id],new Set(['5106-21']),group).length,0);
});
