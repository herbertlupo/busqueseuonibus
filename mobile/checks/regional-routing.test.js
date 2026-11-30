import test from 'node:test';
import assert from 'node:assert/strict';
import {planTrips} from '../src/planner.js';
import {catalogApi,stopLines} from '../src/catalog.js';
const c={lines:{'artesp:1':{id:'artesp:1',code:'001',name:'Osasco',source:'ARTESP'}},stops:{'artesp:o':{id:'artesp:o',lat:-23.53,lon:-46.78,name:'Origem'},'artesp:d':{id:'artesp:d',lat:-23.55,lon:-46.64,name:'Destino'}},trips:{'artesp:t':['artesp:1','Destino','0','artesp:p','artesp:s']},byStop:{'artesp:o':[['artesp:t',0,1,0]],'artesp:d':[['artesp:t',1200,2,1200]]},frequencies:{},scheduledDepartures:{'artesp:t':[28800,32400,36000]},services:{'artesp:s':['20260101','20261231',1,1,1,1,1,1,1]},shapes:{}};
const now=Date.parse('2026-11-30T11:50:00Z');
test('regional routes use scheduled departures and label provider',()=>{
 const p=planTrips(c,c.stops['artesp:o'],c.stops['artesp:d'],now)[0];
 assert.equal(p.minutes,30);assert.equal(p.legs[0].source,'ARTESP');
 assert.equal(stopLines(c,'artesp:o',new Date(now))[0].nextScheduled,'2026-11-30T12:00:00.000Z');
 assert.equal(catalogApi(c,'/lines',{query:'osasco'})[0].id,'artesp:1');
});
