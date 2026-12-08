import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLive} from '../src/live.js';
const now=Date.parse('2026-12-03T20:12:00Z'),id='123';
const c={stops:{[id]:{lat:-23.5,lon:-46.59}},byStop:{[id]:[['T']]},trips:{T:['L','Jardim Selma','0','S']},lines:{L:{code:'5106-21'}},shapes:{S:[[-23.5,-46.62],[-23.5,-46.59],[-23.5,-46.58]]}};
const group={c:'5106-21',cl:321,sl:2,lt0:'JD. SELMA',vs:[{p:12,py:-23.5,px:-46.6,ta:new Date(now).toISOString()}]};
function make(){return makeLive({async request(o){if(o.method==='POST')return {status:200,data:true};if(o.url.endsWith('/Posicao'))return {status:200,data:{hr:'17:12',l:[group]}};return {status:200,data:{hr:'17:12',p:null,ps:[]}};}},async()=> 'fake',async()=>c,()=>now,{sleep:async()=>{}});}
test('official favorite with exact GTFS stop can recover missing arrivals',async()=>{
 const a=await make().api('/official-stops/123/arrivals',{recover:true,lat:-23.5,lon:-46.59});
 assert.equal(a.arrivals.length,1);assert.equal(a.arrivals[0].estimated,true);
});
test('wrong saved coordinates do not enable recovery on a different stop',async()=>{
 const a=await make().api('/official-stops/123/arrivals',{recover:true,lat:-23.6,lon:-46.59});
 assert.equal(a.status,'NO_VERIFIED_STOP');assert.equal(a.arrivals.length,0);
});
