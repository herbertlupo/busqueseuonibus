import test from 'node:test';
import assert from 'node:assert/strict';
import {planTrips,roundPlanTrips,planTripsHybrid,waitSeconds} from '../src/planner.js';
const c={lines:{A:{id:'A',code:'4721-10',name:'A'},B:{id:'B',code:'707A-10',name:'B'},C:{id:'C',code:'4115-10',name:'C'}},stops:{O:{id:'O',name:'Origem',lat:-23.5,lon:-46.6},M:{id:'M',name:'Primeiro ponto',lat:-23.5,lon:-46.57},N:{id:'N',name:'Outro ponto',lat:-23.5,lon:-46.569},D:{id:'D',name:'Destino',lat:-23.5,lon:-46.54}},trips:{T:['A','Conexão','0','P','S'],U:['B','Destino','0','Q','S'],V:['C','Destino','0','R','S']},byStop:{O:[['T',0,1],['V',0,1]],M:[['T',1200,2]],N:[['U',0,1]],D:[['U',1200,2],['V',9600,2]]},frequencies:{T:[[0,86400,600]],U:[[0,86400,600]],V:[[0,86400,600]]},services:{S:['20260101','20261231',1,1,1,1,1,1]},shapes:{}};
const now=Date.parse('2026-11-30T12:00:00Z');

test('round routing finds faster transfer and preserves direct alternative',()=>{
 const r=roundPlanTrips(c,c.stops.O,c.stops.D,now);
 assert.equal(r.truncated,false);assert.deepEqual(r.plans[0].legs.map(l=>l.line),['4721-10','707A-10']);
 assert.equal(r.plans[0].minutes,54);assert.ok(r.plans.some(p=>p.transfers===0));
});
test('round routing preserves exact seconds at tight connection',()=>{
 const q=structuredClone(c);q.frequencies={};q.scheduledStarts={T:32400,U:32575,V:32400};
 q.stops.N={...q.stops.M,id:'N'};q.byStop.M=[['T',115,2]];q.byStop.D=[['U',60,2],['V',9600,2]];
 assert.equal(waitSeconds(q,'U',0,now+175000),0);
 const r=roundPlanTrips(q,q.stops.O,q.stops.D,now);
 assert.equal(r.plans[0].transfers,1);assert.ok(Math.abs(r.plans[0].minutes-235/60)<1e-9);
});
test('round budget exhaustion falls back to legacy',()=>{
 assert.equal(roundPlanTrips(c,c.stops.O,c.stops.D,now,{maxOperations:1}).truncated,true);
 assert.deepEqual(planTripsHybrid(c,c.stops.O,c.stops.D,now,{maxOperations:1})[0].legs.map(l=>l.line),['4721-10','707A-10']);
});
test('round search respects calendar exceptions',()=>{
 const q=structuredClone(c);q.serviceExceptions={S:{'20261130':2}};
 assert.equal(roundPlanTrips(q,q.stops.O,q.stops.D,now).plans.length,0);
});
test('round search finds two transfers',()=>{
 const q=structuredClone(c);q.lines.E={id:'E',code:'E',name:'E'};
 q.stops.P={id:'P',name:'P',lat:-23.5,lon:-46.58};q.stops.Q={id:'Q',name:'Q',lat:-23.5,lon:-46.579};q.stops.R={id:'R',name:'R',lat:-23.5,lon:-46.56};q.stops.S={id:'S',name:'S',lat:-23.5,lon:-46.559};
 delete q.byStop.M;delete q.byStop.N;
 q.trips.W=['E','Middle','0','W','S'];q.frequencies.W=[[0,86400,600]];
 q.byStop.P=[['T',600,2]];q.byStop.Q=[['W',0,1]];q.byStop.R=[['W',600,2]];q.byStop.S=[['U',0,1]];q.byStop.D=[['U',600,2],['V',9600,2]];
 const p=roundPlanTrips(q,q.stops.O,q.stops.D,now).plans[0];assert.equal(p.transfers,2);assert.ok(p.minutes<65);
});
