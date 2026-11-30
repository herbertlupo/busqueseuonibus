import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {arrivalRoutePaths,matchesArrivalVehicle}=require('../../src/main/resources/static/realtime.js');
const points=[[-23.5,-46.6],[-23.51,-46.61]];
test('matches GTFS destination rather than numeric direction',()=>{const a={destination:'Terminal Água Espraiada',direction:2};const p={destination:'Term. Água Espraiada',direction:'0',points};assert.deepEqual(arrivalRoutePaths([p,p,{destination:'Jd Selma',direction:'1',points}],a),[p]);assert.deepEqual(arrivalRoutePaths([p,{...p,direction:'1'}],a),[]);assert.deepEqual(arrivalRoutePaths([p],{destination:'Unknown'}),[]);});
test('selects only the exact arriving bus',()=>{const a={code:'5106-21',prefix:'123',direction:2};const v={line:'5106-21',prefix:'123',direction:2};assert.equal(matchesArrivalVehicle(a,v),true);assert.equal(matchesArrivalVehicle(a,{...v,direction:1}),false);assert.equal(matchesArrivalVehicle(a,{...v,prefix:'124'}),false);});
