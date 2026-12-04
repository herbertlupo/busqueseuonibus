import test from 'node:test';
import assert from 'node:assert/strict';
import {planTrips} from '../src/planner.js';
const c={lines:{A:{id:'A',code:'4721-10',name:'A'},B:{id:'B',code:'707A-10',name:'B'},C:{id:'C',code:'4115-10',name:'C'}},stops:{O:{id:'O',name:'Origem',lat:-23.5,lon:-46.6},M:{id:'M',name:'Primeiro ponto',lat:-23.5,lon:-46.57},N:{id:'N',name:'Outro ponto',lat:-23.5,lon:-46.569},D:{id:'D',name:'Destino',lat:-23.5,lon:-46.54}},trips:{T:['A','Conexão','0','P','S'],U:['B','Destino','0','Q','S'],V:['C','Destino','0','R','S']},byStop:{O:[['T',0,1],['V',0,1]],M:[['T',1200,2]],N:[['U',0,1]],D:[['U',1200,2],['V',9600,2]]},frequencies:{T:[[0,86400,600]],U:[[0,86400,600]],V:[[0,86400,600]]},services:{S:['20260101','20261231',1,1,1,1,1,1]},shapes:{}};
const now=Date.parse('2026-11-30T12:00:00Z');
test('prefers a fast connection across different stop IDs over a slow direct trip',()=>{
 const [best]=planTrips(c,c.stops.O,c.stops.D,now);
 assert.deepEqual(best.legs.map(l=>l.line),['4721-10','707A-10']);
 assert.ok(best.minutes<60);
 assert.ok(best.transfer.meters>90&&best.transfer.meters<120);
 assert.equal(best.minutes,54);
});
test('uses farther boarding stop even when more than 12 nearer stops exist',()=>{
 const copy=structuredClone(c);copy.stops.X={id:'X',name:'Origin outside closest 12',lat:-23.5,lon:-46.604};
 copy.byStop.X=[['T',0,1]];copy.byStop.O=[['V',0,1]];
 for(let i=0;i<15;i++){const id='n'+i;copy.stops[id]={id,name:id,lat:-23.5+i*.00001,lon:-46.6};copy.byStop[id]=[];}
 assert.equal(planTrips(copy,copy.stops.O,copy.stops.D,now)[0].legs[0].from.id,'X');
});
test('calendar exceptions and scheduled departures',()=>{
 const copy=structuredClone(c);copy.frequencies={};copy.scheduledStarts={T:9*3600,U:9*3600+30*60,V:9*3600};copy.serviceExceptions={S:{'20261130':1}};copy.services={};
 const best=planTrips(copy,copy.stops.O,copy.stops.D,now)[0];assert.ok(best.minutes<60);
 copy.serviceExceptions.S['20261130']=2;delete copy.serviceExceptions.S['20261130'];assert.equal(planTrips(copy,copy.stops.O,copy.stops.D,now).length,0);
});

test('finds a faster itinerary with two transfers',()=>{
 const copy=structuredClone(c);
 copy.lines.E={id:'E',code:'E',name:'Middle'};
 copy.stops.P={id:'P',name:'P',lat:-23.5,lon:-46.58};
 copy.stops.Q={id:'Q',name:'Q',lat:-23.5,lon:-46.579};
 copy.stops.R={id:'R',name:'R',lat:-23.5,lon:-46.560};
 copy.stops.S={id:'S',name:'S',lat:-23.5,lon:-46.559};
 copy.byStop.O=[['T',0,1],['V',0,1]];copy.byStop.P=[['T',600,2]];delete copy.byStop.M;delete copy.byStop.N;
 copy.trips.W=['E','Middle','0','W','S'];copy.frequencies.W=[[0,86400,600]];
 copy.byStop.Q=[['W',0,1]];copy.byStop.R=[['W',600,2]];copy.byStop.S=[['U',0,1]];copy.byStop.D=[['U',600,2],['V',9600,2]];
 const best=planTrips(copy,copy.stops.O,copy.stops.D,now)[0];assert.equal(best.transfers,2);assert.equal(best.connections.length,2);assert.ok(best.minutes<65);
});

test('keeps more than five distinct direct alternatives',()=>{const copy=structuredClone(c);copy.lines={};copy.trips={};copy.byStop={O:[],D:[]};copy.frequencies={};for(let i=0;i<10;i++){const id='R'+i;copy.lines[id]={id,code:id,name:id};copy.trips[id]=[id,'Destino','0','P','S'];copy.byStop.O.push([id,0,1]);copy.byStop.D.push([id,600+i*60,2]);copy.frequencies[id]=[[0,86400,600]];}const routes=planTrips(copy,copy.stops.O,copy.stops.D,now,{limit:8});assert.equal(routes.length,8);assert.equal(new Set(routes.map(r=>r.legs[0].line)).size,8);});

test('candidate shortlist reserves a one-transfer option among many fast direct options',()=>{
 const copy=structuredClone(c);
 for(let i=0;i<9;i++){
  const id='direct'+i;copy.lines[id]={id,code:id,name:id};copy.trips[id]=[id,'Destino','0','P','S'];
  copy.byStop.O.push([id,0,1]);copy.byStop.D.push([id,600+i*60,2]);copy.frequencies[id]=[[0,86400,600]];
 }
 const candidates=planTrips(copy,copy.stops.O,copy.stops.D,now,{limit:8});
 assert.equal(candidates.length,8);
 assert.ok(candidates.some(q=>q.transfers===1));
});
