import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLive} from '../src/live.js';
const id='1234567',line='477P-10',now=Date.parse('2026-12-02T19:54:00Z');
const c={lines:{L:{code:line}},stops:{[id]:{lat:-23.5,lon:-46.6}},trips:{T:['L','Ipiranga','0']},byStop:{[id]:[['T',0]]}};
const group={c:line,cl:123,sl:2,lt0:'RIO PEQUENO',lt1:'IPIRANGA',vs:[{p:51145,t:'17:11',ta:new Date(now-80000).toISOString()}]};
function fixture(groups,reference='16:54',stopId=id){
 const calls=[];const live=makeLive({async request(o){calls.push(o.url);
 if(o.method==='POST')return {status:200,data:true};
 if(!o.url.includes('/Previsao/Parada?'))throw Error('Unexpected extra lookup');
 return {status:200,data:{hr:reference,p:{cp:Number(stopId),py:-23.5,px:-46.6,l:groups}}};
 }},async()=> 'test',async()=>c,()=>now);
 return {live,calls};
}
test('regression: preserve official 477P-10 prefix 51145 despite opposite GTFS headsign',async()=>{
 const {live,calls}=fixture([group]);const result=await live.api('/stops/'+id+'/arrivals');
 assert.equal(result.status,'ONLINE');assert.equal(result.arrivals.length,1);
 assert.equal(result.arrivals[0].prefix,'51145');assert.equal(result.arrivals[0].time,'17:11');assert.equal(result.arrivals[0].direction,2);assert.equal(result.arrivals[0].destination,'RIO PEQUENO');assert.equal(calls.length,2);
});
test('regression: both official directions and multiple buses are returned unchanged',async()=>{
 const other={...group,cl:124,sl:1,lt0:'IPIRANGA',vs:[{...group.vs[0],p:51146},{...group.vs[0],p:51147}]};
 const {live}=fixture([group,other]);const result=await live.api('/stops/'+id+'/arrivals');
 assert.deepEqual(result.arrivals.map(v=>v.prefix),['51145','51146','51147']);
});
test('regression: reference older than three minutes and missing reference do not erase the official payload',async()=>{
 for(const reference of ['16:49','']){
  const {live}=fixture([group],reference);const result=await live.api('/stops/'+id+'/arrivals');
  assert.equal(result.arrivals.length,1);assert.equal(result.reference,reference);
 }
});
test('original exact stop validation remains in place',async()=>{
 const {live}=fixture([group],'16:54','7654321');assert.equal((await live.api('/stops/'+id+'/arrivals')).status,'NO_VERIFIED_STOP');
});
test('missing official arrivals does not fabricate a GPS ETA',async()=>{
 const {live,calls}=fixture([]);const result=await live.api('/stops/'+id+'/arrivals');assert.equal(result.status,'NO_PREDICTION');assert.equal(result.arrivals.length,0);assert.equal(calls.length,2);
});
