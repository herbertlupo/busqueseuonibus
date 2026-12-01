import test from 'node:test';import assert from 'node:assert/strict';import {regionalEstimates,retainRegionalEta,smoothRegionalEta,regionalVehicleDestination} from '../src/regional-eta.js';
test('ETA requires verified stop, recent GPS, forward movement and distinct fixes',()=>{
 const now=Date.parse('2026-12-01T03:00:00Z'),lineId='artesp:279',stopId='artesp:1';
 const c={lines:{[lineId]:{source:'ARTESP',code:'279'}},stops:{[stopId]:{lat:-23.5,lon:-46.59}},byStop:{[stopId]:[['T']]},trips:{T:[lineId,'Terminal','0','S']},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]]}};
 const v={prefix:'80005',direction:'circular',lat:-23.5,lon:-46.60,capturedAt:new Date(now).toISOString()},old={...v,lon:-46.601,capturedAt:new Date(now-30000).toISOString()},previous=new Map([['80005:circular',old]]);
 const a=regionalEstimates(c,stopId,lineId,[v],previous,now);assert.equal(a.length,1);assert.ok(Date.parse(a[0].etaAt)-now>280000);
 assert.equal(regionalEstimates(c,stopId,lineId,[v],new Map(),now).length,0);assert.equal(regionalEstimates(c,stopId,lineId,[{...v,lastKnown:true}],previous,now).length,0);assert.equal(regionalEstimates(c,stopId,lineId,[v],previous,now+91000).length,0);assert.equal(regionalEstimates(c,'unknown',lineId,[v],previous,now).length,0);
});

test('cached estimate is discarded after a confirmed pass or expiration',()=>{
 const now=Date.parse('2026-12-01T17:46:00Z'),c={shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]]}};
 const row={prefix:'1',direction:'ida',shape:'S',stopAlong:2039,vehicleAlong:1020,capturedAt:new Date(now).toISOString(),etaAt:new Date(now+480000).toISOString()};
 assert.equal(retainRegionalEta(c,row,[],now+60000).held,true);
 assert.equal(retainRegionalEta(c,row,[],now+121000),null);
 assert.equal(retainRegionalEta(c,row,[{prefix:'1',direction:'ida',lat:-23.5,lon:-46.588,capturedAt:new Date(now+10000).toISOString()}],now+10000),null);
});

test('isolated 23 to 50 to 18 minute oscillation is filtered per distinct GPS fix',()=>{
 const t=Date.parse('2026-12-01T18:00:00Z'),m=60000;
 const fix=(elapsed,remaining)=>({prefix:'28001',direction:'ida',shape:'S',stopAlong:10000,capturedAt:new Date(t+elapsed).toISOString(),etaAt:new Date(t+elapsed+remaining*m).toISOString()});
 const start=fix(0,23),bad=fix(30000,50),held=smoothRegionalEta(bad,start,t+30000);
 assert.equal(held.etaAt,start.etaAt);assert.equal(held.held,true);
 assert.deepEqual(smoothRegionalEta(bad,held,t+35000),held);
 const recovered=smoothRegionalEta(fix(60000,18),held,t+60000);
 assert.ok(Date.parse(recovered.etaAt)>=t+19*m&&Date.parse(recovered.etaAt)<=t+23*m);
 assert.notEqual(recovered.held,true);
});
test('a sustained delay adjusts ETA after three distinct fixes',()=>{
 const t=Date.parse('2026-12-01T18:00:00Z'),m=60000;
 const fix=(s,r)=>({shape:'S',stopAlong:10000,capturedAt:new Date(t+s).toISOString(),etaAt:new Date(t+s+r*m).toISOString()});
 let row=fix(0,23);
 for(const elapsed of [30000,60000]){row=smoothRegionalEta(fix(elapsed,50),row,t+elapsed);assert.equal(Date.parse(row.etaAt),t+23*m);}
 row=smoothRegionalEta(fix(90000,50),row,t+90000);
 assert.ok(Date.parse(row.etaAt)>t+23*m);assert.ok(Date.parse(row.etaAt)<=t+28*m);
 assert.notEqual(row.held,true);
});

test('ARTESP destination uses actual direction headsign; unknown direction stays generic',()=>{
 const lineId='artesp:280',c={lines:{[lineId]:{source:'ARTESP'}},trips:{A:[lineId,'SAO BERNARDO DO CAMPO (TERMINAL PACO - SAO BERNARDO)','0','S'],B:[lineId,'OSASCO (CENTRO)','1','R']},shapes:{}};
 assert.equal(regionalVehicleDestination(c,lineId,{direction:'ida',destination:'Ida'}),'SAO BERNARDO DO CAMPO (TERMINAL PACO - SAO BERNARDO)');
 assert.equal(regionalVehicleDestination(c,lineId,{direction:'volta',destination:'Volta'}),'OSASCO (CENTRO)');
 assert.equal(regionalVehicleDestination(c,lineId,{direction:'circular',destination:'Circular'}),'Circular');
});
test('regional ETA cannot select the opposite direction even if geometry matches',()=>{
 const now=Date.parse('2026-12-01T03:00:00Z'),lineId='artesp:280',stopId='artesp:1';
 const c={lines:{[lineId]:{source:'ARTESP',code:'280'}},stops:{[stopId]:{lat:-23.5,lon:-46.59}},byStop:{[stopId]:[['T'],['U']]},trips:{T:[lineId,'São Bernardo','0','S'],U:[lineId,'Osasco','1','S']},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]]}};
 const v={prefix:'123',direction:'volta',lat:-23.5,lon:-46.60,capturedAt:new Date(now).toISOString()},old={...v,lon:-46.601,capturedAt:new Date(now-30000).toISOString()};
 const rows=regionalEstimates(c,stopId,lineId,[v],new Map([['123:volta',old]]),now);
 assert.equal(rows.length,1);assert.equal(rows[0].destination,'Osasco');assert.equal(rows[0].gtfsDirection,'1');
});
