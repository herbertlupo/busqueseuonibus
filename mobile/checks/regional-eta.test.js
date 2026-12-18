import test from 'node:test';import assert from 'node:assert/strict';import {regionalEstimates,retainRegionalEta,smoothRegionalEta,regionalVehicleDestination} from '../src/regional-eta.js';
test('ETA uses first fresh fix, then observed movement, and requires verified stop',()=>{
 const now=Date.parse('2026-12-01T03:00:00Z'),lineId='artesp:279',stopId='artesp:1';
 const c={lines:{[lineId]:{source:'ARTESP',code:'279'}},stops:{[stopId]:{lat:-23.5,lon:-46.59}},byStop:{[stopId]:[['T']]},trips:{T:[lineId,'Terminal','0','S']},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]]}};
 const v={prefix:'80005',direction:'circular',lat:-23.5,lon:-46.60,capturedAt:new Date(now).toISOString()},old={...v,lon:-46.601,capturedAt:new Date(now-30000).toISOString()},previous=new Map([['80005:circular',old]]);
 const a=regionalEstimates(c,stopId,lineId,[v],previous,now);assert.equal(a.length,1);assert.ok(Date.parse(a[0].etaAt)-now>280000);
 const initial=regionalEstimates(c,stopId,lineId,[v],new Map(),now);assert.equal(initial.length,1);assert.equal(initial[0].estimateMethod,'GPS_AVERAGE');assert.equal(a[0].estimateMethod,'GPS_MOVEMENT');assert.equal(regionalEstimates(c,stopId,lineId,[{...v,lastKnown:true}],previous,now).length,0);assert.equal(regionalEstimates(c,stopId,lineId,[v],previous,now+91000).length,0);assert.equal(regionalEstimates(c,'unknown',lineId,[v],previous,now).length,0);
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
 assert.equal(held.etaAt,start.etaAt);assert.equal(held.smoothed,true);assert.notEqual(held.held,true);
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

test('first fix and stopped vehicle remain estimates; a passed bus never becomes an arrival',()=>{
 const now=Date.parse('2026-12-17T22:30:00Z'),line='artesp:263',stop='artesp:belini';
 const c={lines:{[line]:{source:'ARTESP',code:'263'}},stops:{[stop]:{lat:-23.5,lon:-46.59}},byStop:{[stop]:[['A']]},trips:{A:[line,'Vila Yara','0','S'],B:[line,'Destino oposto','1','R']},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]],R:[[-23.5,-46.58],[-23.5,-46.59],[-23.5,-46.61]]},regionalShapeSpeeds:{S:5}};
 const v={prefix:'41',direction:'ida',lat:-23.5,lon:-46.60,capturedAt:new Date(now).toISOString()};
 const old={...v,lon:-46.60001,capturedAt:new Date(now-30000).toISOString()};
 const predict=(v,prev=new Map())=>regionalEstimates(c,stop,line,[v],prev,now);
 const initial=predict(v)[0];assert.equal(initial.estimateMethod,'GPS_AVERAGE');assert.equal(initial.speedKmh,18);assert.ok(initial.remainingMeters>1000);
 const stopped=predict(v,new Map([['41:ida',old]]))[0];assert.equal(stopped.estimateMethod,'GPS_STOPPED');assert.ok(Date.parse(stopped.etaAt)>Date.parse(initial.etaAt));
 assert.equal(predict({...v,lon:-46.58999}).length,0,'even a nearby bus past the platform is excluded');
 assert.equal(predict({...v,direction:'volta'}).length,0,'other direction does not board at this stop');
 assert.equal(predict({...v,lat:-23.51}).length,0,'off-route fix cannot support ETA');
 assert.equal(predict(v,new Map([['41:ida',{...old,lon:-46.599}]] )).length,0,'backwards trajectory');
 const at=predict({...v,lon:-46.59})[0];assert.equal(at.atStop,true);
 const staleAt=predict({...v,lon:-46.59,capturedAt:new Date(now-45000).toISOString()})[0];assert.equal(staleAt.atStop,false);assert.ok(Date.parse(staleAt.etaAt)>now);
});

test('an ambiguous route branch that does not serve this stop cannot be claimed as arriving',()=>{
 const now=Date.now(),line='artesp:086',stop='artesp:1';
 const c={lines:{[line]:{source:'ARTESP',code:'086'}},stops:{[stop]:{lat:-23.5,lon:-46.59}},byStop:{[stop]:[['T']]},trips:{T:[line,'Lapa','0','S'],U:[line,'Lapa','0','B']},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59]],B:[[-23.5,-46.61],[-23.5,-46.60],[-23.51,-46.60]]}};
 const v={prefix:'8',direction:'ida',lat:-23.5,lon:-46.605,capturedAt:new Date(now).toISOString()};
 assert.equal(regionalEstimates(c,stop,line,[v],new Map(),now).length,0);
 assert.equal(regionalEstimates(c,stop,line,[{...v,lon:-46.595}],new Map(),now).length,1);
});

test('a bus just beyond the last shape vertex cannot be classified as at the terminal',()=>{
 const line='artesp:263',stop='artesp:terminal',now=Date.now(),c={lines:{[line]:{source:'ARTESP',code:'263'}},stops:{[stop]:{lat:-23.5,lon:-46.59}},byStop:{[stop]:[['A']]},trips:{A:[line,'Terminal','0','S']},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59]]}};
 const v={prefix:'1',direction:'ida',lat:-23.5,lon:-46.5899,capturedAt:new Date(now).toISOString()};
 assert.equal(regionalEstimates(c,stop,line,[v],new Map(),now).length,0);
});
