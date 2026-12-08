import test from 'node:test';
import assert from 'node:assert/strict';
import {directPlanTrips,planTripsHybrid} from '../src/planner.js';
import {distinctOptions} from '../src/journey-timing.js';
import {sortJourneys} from '../src/journey-sheet.js';
import {compareRecommended} from '../src/journey-ranking.js';
const now=Date.parse('2026-12-01T12:00:00Z');
const stop=(id,lon)=>({id,name:id,lat:-23.5,lon});
const c={lines:{A:{id:'A',code:'A',name:'Direct'},B:{id:'B',code:'B',name:'Connection'},C:{id:'C',code:'C',name:'Connection'}},
 stops:{O:stop('O',-46.60),X:stop('X',-46.604),M:stop('M',-46.57),D:stop('D',-46.54)},
 trips:{A:['A','Destino','0','a','S'],B:['B','Conexão','0','b','S'],C:['C','Destino','0','c','S']},
 byStop:{O:[['A',0,1]],X:[['B',0,1]],M:[['B',600,2],['C',0,1]],D:[['A',1860,2],['C',600,2]]},
 frequencies:{A:[[0,86400,120]],B:[[0,86400,120]],C:[[0,86400,120]]},services:{S:['20260101','20261231',1,1,1,1,1,1,1]},shapes:{}};
test('direct trip from the actual nearby stop survives search and recommendation',()=>{
 const d=directPlanTrips(c,c.stops.O,c.stops.D,now);
 assert.equal(d[0].legs[0].from.id,'O');assert.equal(d[0].transfers,0);assert.equal(d[0].walking,0);
 const p=planTripsHybrid(c,c.stops.O,c.stops.D,now);
 assert.equal(p[0].legs[0].line,'A');assert.equal(p[0].transfers,0);
 assert.ok(p.some(x=>x.transfers===1));
 assert.equal(sortJourneys(p,'fastest')[0].transfers,1);
 assert.equal(sortJourneys(p,'recommended')[0].transfers,0);
 assert.equal(distinctOptions(p)[0].transfers,0);
});
test('direct pass protects route even when round budget is exhausted',()=>{
 assert.equal(planTripsHybrid(c,c.stops.O,c.stops.D,now,{maxOperations:1,limit:1})[0].legs[0].line,'A');
});
test('direct search rejects reverse order and inactive schedules',()=>{
 assert.equal(directPlanTrips(c,c.stops.D,c.stops.O,now).length,0);
 const closed=structuredClone(c);closed.serviceExceptions={S:{'20261201':2}};
 assert.equal(directPlanTrips(closed,c.stops.O,c.stops.D,now).length,0);
});
test('large time savings can outweigh a transfer; keep both alternatives',()=>{
 const direct={minutes:80,transfers:0,walking:50},connection={minutes:25,transfers:1,walking:300};
 assert.ok(compareRecommended(connection,direct)<0);
});
