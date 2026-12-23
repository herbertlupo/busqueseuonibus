import test from 'node:test';import assert from 'node:assert/strict';
import {makeLive} from '../src/live.js';
import {createTransport,ttlFor,referenceAge} from '../src/live-resilience.js';
const start=Date.parse('2026-12-02T19:54:00Z');
const group=(cl,sl,p)=>({c:'477P-10',cl,sl,lt0:'Destino '+sl,vs:[{p,px:-46.6,py:-23.5,ta:new Date(start).toISOString()}]});
test('targeted position query preserves both official direction codes and falls back to full fleet',async()=>{
 let clock=start,calls=[],fail=false;const g=[group(12,1,100),group(13,2,200)];
 const http={async request(o){calls.push(o.url);if(o.method==='POST')return {status:200,data:true};if(o.url.endsWith('/Posicao'))return {status:200,data:{hr:'16:54',l:g}};const code=Number(o.url.split('=').at(-1));return fail?{status:404}:{status:200,data:{hr:'16:54',vs:g.find(x=>x.cl===code).vs}};}};
 const client=makeLive(http,async()=> 'fake',async()=>({}),()=>clock,{sleep:async()=>{},random:()=>0});
 assert.equal((await client.api('/vehicles',{line:'477P-10'})).vehicles.length,2);clock+=16000;
 assert.deepEqual((await client.api('/vehicles',{line:'477P-10'})).vehicles.map(v=>v.prefix),['100','200']);assert.ok(calls.some(x=>x.endsWith('codigoLinha=12'))&&calls.some(x=>x.endsWith('codigoLinha=13')));
 clock+=16000;fail=true;assert.equal((await client.api('/vehicles',{line:'477P-10'})).vehicles.length,2);
});
test('retry and circuit breaker count transient failures, p95 is numeric',async()=>{
 let now=0;const t=createTransport({request:async()=>{now+=10;return {status:503}},now:()=>now,sleep:async n=>{now+=n},random:()=>0});
 await assert.rejects(t.send('/Posicao'),/SERVER_ERROR/);
 await assert.rejects(t.send('/Posicao'),/SERVER_ERROR/);
 await assert.rejects(t.send('/Posicao'),/CIRCUIT_OPEN/);
 assert.equal(t.snapshot().total,5);assert.equal(t.snapshot().byEndpoint['/Posicao'].p95Ms,10);
});
test('429 respects Retry-After without retry storm',async()=>{
 const t=createTransport({request:async()=>({status:429,headers:{'Retry-After':'120'}}),now:()=>0,sleep:async()=>{throw Error('unexpected retry')}});
 await assert.rejects(t.send('/Posicao'),/RATE_LIMITED/);await assert.rejects(t.send('/Posicao'),/CIRCUIT_OPEN/);assert.equal(t.snapshot().total,1);
});
test('stale arrivals are labeled and never converted to invented estimates',async()=>{
 let now=start,fail=false;
 const c={stops:{123:{lat:-23.5,lon:-46.6}},byStop:{123:[['T']]},trips:{T:['L']},lines:{L:{code:'477P-10'}}};
 const client=makeLive({async request(o){if(o.method==='POST')return {status:200,data:true};if(fail)return {status:503};return {status:200,data:{hr:'16:54',p:{cp:123,py:-23.5,px:-46.6,l:[{...group(12,1,100),vs:[{p:100,t:'17:11',ta:new Date(start).toISOString()}]}]}}};}},async()=> 'fake',async()=>c,()=>now,{sleep:async()=>{},random:()=>0});
 assert.equal((await client.api('/stops/123/arrivals')).status,'ONLINE');now+=31000;fail=true;const a=await client.api('/stops/123/arrivals');assert.equal(a.status,'DEGRADED');assert.equal(a.arrivals[0].stale,true);assert.equal(a.arrivals[0].time,'17:11');
 now+=180001;assert.equal((await client.api('/stops/123/arrivals')).arrivals.length,0);
});
test('TTL by endpoint and reference time across midnight',()=>{
 assert.equal(ttlFor('/Posicao/Linha?codigoLinha=12'),15000);assert.equal(ttlFor('/Previsao/Parada'),30000);assert.equal(ttlFor('/Corredor'),21600000);
 assert.equal(referenceAge({hr:'23:59'},Date.parse('2026-12-03T03:00:15Z')),75000);
});
