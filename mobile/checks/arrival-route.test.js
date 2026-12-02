import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {arrivalRoutePaths,arrivalItineraryPaths,matchesArrivalVehicle,selectedDirectionPaths,vehicleMatchesSelectedLine}=require('../../src/main/resources/static/realtime.js');
const points=[[-23.5,-46.6],[-23.51,-46.61]];
test('matches GTFS destination rather than numeric direction',()=>{const a={destination:'Terminal Água Espraiada',direction:2};const p={destination:'Term. Água Espraiada',direction:'0',points};assert.deepEqual(arrivalRoutePaths([p,p,{destination:'Jd Selma',direction:'1',points}],a),[p]);assert.deepEqual(arrivalRoutePaths([p,{...p,direction:'1'}],a),[]);assert.deepEqual(arrivalRoutePaths([p],{destination:'Unknown'}),[]);});
test('selects only the exact arriving bus',()=>{const a={code:'5106-21',prefix:'123',direction:2};const v={line:'5106-21',prefix:'123',direction:2};assert.equal(matchesArrivalVehicle(a,v),true);assert.equal(matchesArrivalVehicle(a,{...v,direction:1}),false);assert.equal(matchesArrivalVehicle(a,{...v,prefix:'124'}),false);});

test('itinerary only includes variants serving selected boarding stop',()=>{
 const boarding={id:'S',lat:-23.5,lon:-46.6};const a={destination:'Centro'};
 const selected={destination:'Centro',direction:'0',points,stops:[boarding,{id:'A',lat:-23.51,lon:-46.61}]};
 const other={...selected,stops:[{id:'B',lat:-23.5,lon:-46.6}]};
 assert.deepEqual(arrivalItineraryPaths([selected,other,{...selected,destination:'Bairro',direction:'1'}],a,boarding),[selected]);
 assert.deepEqual(arrivalItineraryPaths([other],a,boarding),[]);
});

test('line selection isolates the selected direction and stop',()=>{
 const s={id:'S'},a={direction:'0',destination:'Ipiranga',stops:[s]},b={direction:'1',destination:'Rio Pequeno',stops:[{id:'B'}]};
 assert.deepEqual(selectedDirectionPaths([a,b],{direction:'0',destination:'Ipiranga'},s),[a]);
});
test('line map retains both directions and nonmatching GPS destination labels',()=>{
 const line={code:'477P-10',direction:'0',destination:'Ipiranga'};
 for(const destination of ['IPIRANGA','RIO PEQUENO','',null])assert.equal(vehicleMatchesSelectedLine({line:'477P-10',direction:2,destination},line),true);
 assert.equal(vehicleMatchesSelectedLine({line:'6412-10',destination:'Ipiranga'},line),false);
 assert.equal(vehicleMatchesSelectedLine({line:'477P-10',source:'ARTESP'},line),false);
 assert.equal(vehicleMatchesSelectedLine({line:'280',source:'ARTESP',destination:'Ida'},{code:'280',source:'ARTESP',destination:'São Bernardo'}),true);
});
