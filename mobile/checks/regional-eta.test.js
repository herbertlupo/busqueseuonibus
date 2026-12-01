import test from 'node:test';import assert from 'node:assert/strict';import {regionalEstimates} from '../src/regional-eta.js';
test('ETA requires verified stop, recent GPS, forward movement and distinct fixes',()=>{
 const now=Date.parse('2026-12-01T03:00:00Z'),lineId='artesp:279',stopId='artesp:1';
 const c={lines:{[lineId]:{source:'ARTESP',code:'279'}},stops:{[stopId]:{lat:-23.5,lon:-46.59}},byStop:{[stopId]:[['T']]},trips:{T:[lineId,'Terminal','0','S']},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]]}};
 const v={prefix:'80005',direction:'circular',lat:-23.5,lon:-46.60,capturedAt:new Date(now).toISOString()},old={...v,lon:-46.601,capturedAt:new Date(now-30000).toISOString()},previous=new Map([['80005:circular',old]]);
 const a=regionalEstimates(c,stopId,lineId,[v],previous,now);assert.equal(a.length,1);assert.ok(Date.parse(a[0].etaAt)-now>280000);
 assert.equal(regionalEstimates(c,stopId,lineId,[v],new Map(),now).length,0);assert.equal(regionalEstimates(c,stopId,lineId,[{...v,lastKnown:true}],previous,now).length,0);assert.equal(regionalEstimates(c,stopId,lineId,[v],previous,now+91000).length,0);assert.equal(regionalEstimates(c,'unknown',lineId,[v],previous,now).length,0);
});
