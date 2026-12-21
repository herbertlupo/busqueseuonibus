import test from 'node:test';
import assert from 'node:assert/strict';
import {parseWalking,createWalkingRouter,stylePlan,walkTotal,navigationStatus} from '../src/journey-navigation.js';
const a={lat:-23.5,lon:-46.6},b={lat:-23.501,lon:-46.601},c={lat:-23.52,lon:-46.62};
const p={origin:a,dest:c,walkStart:150,walkStartMinutes:2,walkEnd:0,walkEndMinutes:0,legs:[{from:b,to:c,wait:1}]};
const response={features:[{geometry:{type:'MultiLineString',coordinates:[[[-46.6,-23.5],[-46.6,-23.501],[-46.601,-23.501]]]},properties:{distance:220,time:240}}]};
test('pedestrian geometry converts longitude and latitude',()=>{assert.deepEqual(parseWalking(response,a,b).points[0][1],[-23.501,-46.6]);assert.equal(parseWalking(response,a,b).minutes,4);assert.throws(()=>parseWalking(response,c,b));});
test('router caches success, avoids same point, flags connection risk',async()=>{let calls=0;const route=createWalkingRouter({get:async()=>{calls++;return {status:200,data:response};}});const plan=stylePlan(p);plan.walkRoutes=await route(plan,'example');await route(plan,'example');assert.equal(calls,1);assert.equal(plan.legs[0].color,'#087f83');assert.equal(walkTotal(plan),220);assert.match(navigationStatus(plan),/ultrapassar/);});
test('failed or hanging request returns clearly approximate segment',async()=>{const route=createWalkingRouter({get:async()=>({status:503})});const r=await route(p,'example');assert.equal(r['walk-start'].approximate,true);assert.equal(r['walk-end'].approximate,false);});

test('preserves official line colors but separates repeated colors on map',()=>{const result=stylePlan({legs:[{color:'#006633',source:'SPTrans'},{color:'#006633',source:'SPTrans'},{color:'#a00000',source:'SPTrans'}]});assert.equal(result.legs[0].lineColor,'#006633');assert.equal(result.legs[1].lineColor,'#006633');assert.notEqual(result.legs[0].color,result.legs[1].color);assert.equal(result.legs[2].lineColor,'#a00000');});

test('routine route notice is hidden',()=>{const plan=stylePlan(p);plan.walkRoutes={};assert.doesNotMatch(navigationStatus(plan),/Geoapify|GTFS|sem trânsito ao vivo/);});
test('walking geometry rejects a large discontinuity instead of pretending a direct walk',()=>{
 const result={features:[{geometry:{type:'MultiLineString',coordinates:[[[-46.6,-23.5],[-46.6,-23.5001]],[[-46.6009,-23.5009],[-46.601,-23.501]]]},properties:{distance:220,time:240}}]};
 assert.throws(()=>parseWalking(result,a,b),/descontínua/);
});
