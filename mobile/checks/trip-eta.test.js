import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateTripEta,timingProfile,sameTrip} from '../src/trip-eta.js';
import {trackingPlan} from '../src/trip-tracking.js';
import {renderTripEta} from '../src/journey-view.js';
const t=Date.parse('2026-12-01T12:00:00Z'),m=60000;
const stops=Array.from({length:4},(_,i)=>({name:'P'+i,lat:-23.5-i*.001,lon:-46.6}));
const leg={line:'123',source:'SPTrans',stops,minutes:15,stopMinutes:[0,3,8,15],wait:2};
const plan={dest:stops.at(-1),legs:[leg],walkStartMinutes:0,walkEndMinutes:20};
const payload=trackingPlan(plan,t);
const state={active:true,plan:payload,legIndex:0,phase:'riding',last:0,boardedAt:t,progressAt:t,gpsFresh:true};
test('GTFS segment durations retained; final walk excluded',()=>{
 assert.deepEqual(timingProfile(payload.legs[0]),[0,3,8,15]);
 assert.equal(estimateTripEta(state,t).minutes,15);
 assert.equal(estimateTripEta(state,t+m).minutes,14);
 assert.equal(estimateTripEta({...state,last:1,progressAt:t+3*m},t+3*m).minutes,12);
 assert.equal(estimateTripEta({...state,last:2,progressAt:t+8*m},t+8*m).minutes,7);
 assert.equal(estimateTripEta({...state,phase:'alight',last:3},t+15*m).minutes,0);
});
test('observed slower or faster movement adjusts remaining duration',()=>{
 const slow=estimateTripEta({...state,last:1,progressAt:t+6*m},t+6*m).minutes;
 const fast=estimateTripEta({...state,last:1,progressAt:t+2*m},t+2*m).minutes;
 assert.ok(slow>12&&fast<12);
 assert.ok(estimateTripEta({...state,last:2,progressAt:t+8*m},t+30*m).minutes>0);
 assert.equal(estimateTripEta({...state,gpsFresh:false},t),null);
});
test('future connections and their waiting time included, but no final walk',()=>{
 const p=trackingPlan({...plan,legs:[leg,{...leg,line:'456',minutes:10,wait:3}],connections:[{minutes:2,buffer:1}]},t);
 assert.equal(estimateTripEta({...state,plan:p},t).minutes,31);
 assert.equal(estimateTripEta({...state,plan:p,phase:'alight',last:3},t).minutes,16);
});
test('header updates only ETA fields and matching trip is required by caller',()=>{
 const value={},label={},root={querySelector:s=>s.endsWith('strong')?value:label};
 renderTripEta(root,estimateTripEta(state,t));
 assert.equal(value.textContent,'15 min');assert.equal(label.textContent,'Chegada prevista 09:15');
 assert.ok(sameTrip(plan,payload));assert.equal(sameTrip({...plan,legs:[{...leg,line:'999'}]},payload),false);
});
