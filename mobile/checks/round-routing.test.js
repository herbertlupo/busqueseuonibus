import test from 'node:test';
import assert from 'node:assert/strict';
import {planTrips,roundPlanTrips,planTripsHybrid,waitSeconds,closeTransferVariant} from '../src/planner.js';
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

test('independent transfer pass protects different first lines despite round budget',()=>{
 const q=structuredClone(c);q.lines.A.code='477P-10';q.lines.B.code='4732-31';
 // Synthetic congestion case: numerous labels reach the same connection.
 // The target pair remains eligible even if the round search stops early.
 for(let i=0;i<24;i++){const id='R'+i;q.lines[id]={id,code:id,name:id};q.trips[id]=[id,'Conexão','0','P','S'];q.byStop.O.push([id,0,1]);q.byStop.M.push([id,1200-i,2]);q.frequencies[id]=[[0,86400,600]];}
 const independent=planTrips(q,q.stops.O,q.stops.D,now,{limit:36,preserveLines:true,oneTransferOnly:true});
 assert.ok(independent.some(p=>p.legs.map(l=>l.line).join('>')==='477P-10>4732-31'));
 const hybrid=planTripsHybrid(q,q.stops.O,q.stops.D,now,{limit:36,maxOperations:1});
 assert.ok(hybrid.some(p=>p.legs.map(l=>l.line).join('>')==='477P-10>4732-31'));
});

test('recovers the close interchange instead of a longer walk on the same pair of lines',()=>{
 const q=structuredClone(c);
 q.stops.P={id:'P',name:'Far exit',lat:-23.5,lon:-46.575};
 q.stops.Q={id:'Q',name:'Far boarding',lat:-23.5,lon:-46.571};
 q.stops.N.lon=-46.5698;
 q.byStop.P=[['T',600,2]];q.byStop.M=[['T',1200,3]];
 q.byStop.Q=[['U',0,1]];q.byStop.N=[['U',300,2]];q.byStop.D=[['U',1200,3],['V',9600,2]];
 const far={origin:q.stops.O,dest:q.stops.D,minutes:80,transfers:1,walkStart:0,walkEnd:0,connections:[{meters:408}],legs:[{tripId:'T',from:q.stops.O,to:q.stops.P,departureOffset:0},{tripId:'U',from:q.stops.Q,to:q.stops.D}]};
 const short=closeTransferVariant(q,far,now);
 assert.ok(short);assert.equal(short.legs[0].to.id,'M');assert.equal(short.legs[1].from.id,'N');assert.ok(short.connections[0].meters<30);
});
