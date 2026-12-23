import test from 'node:test';
import assert from 'node:assert/strict';
import {activeWalkingStage,walkingProgress,walkingText,passengerHeading,walkLines} from '../src/journey-live-navigation.js';
const p=(x,y=0,name='Ponto')=>({lat:-23.5+y/111200,lon:-46.62+x/102000,name});
const c=p=>[p.lat,p.lon];
const route=(points,meters)=>({points:[points.map(c)],meters,minutes:Math.ceil(meters/75),approximate:false});
const gps=(point,accuracy=8,heading=null,speed=null)=>({timestamp:Date.now(),coords:{latitude:point.lat,longitude:point.lon,accuracy,heading,speed}});
const a=p(0,0,'Origem'),b=p(200,0,'Embarque'),t=p(600,0,'Baldeação'),n=p(700,0,'Próxima linha'),end=p(900,0,'Desembarque'),dest=p(1000,0,'Destino');
const plan={origin:a,dest,legs:[{line:'A',from:b,to:t,stops:[b,t]},{line:'B',from:n,to:end,stops:[n,end]}],walkRoutes:{'walk-start':route([a,p(100),b],200),'walk-1':route([t,n],100),'walk-end':route([end,dest],100)}};
const state=(phase,i=0)=>({active:true,phase,legIndex:i});
test('walking phases select the actual initial, transfer, and final street paths',()=>{
 const start=activeWalkingStage(plan,state('waiting')),transfer=activeWalkingStage(plan,state('waiting',1)),finish=activeWalkingStage(plan,state('walking',1));
 assert.equal(start.target,b);assert.equal(start.id,'walk-start');assert.equal(transfer.target,n);assert.equal(transfer.id,'walk-1');assert.equal(finish.target,dest);
 assert.equal(activeWalkingStage(plan,state('riding')),null);assert.equal(activeWalkingStage(plan,state('alight')),null);
});
test('walking progress follows phone GPS, preserves route vertices, and stops guiding at the point',()=>{
 const stage=activeWalkingStage(plan,state('waiting'));
 const result=walkingProgress(stage,gps(p(125)));
 assert.ok(Math.abs(result.meters-75)<=1);assert.equal(result.offRoute,false);assert.equal(result.passed[0].length,3);
 assert.ok(Math.abs(result.remaining[0][0][1]-c(p(125))[1])<1e-9);
 assert.match(walkingText(stage,result,true).detail,/75 m/);
 const at=walkingProgress(stage,gps(b));assert.equal(at.arrived,true);assert.equal(at.remaining.length,0);assert.match(walkingText(stage,at,true).detail,/Aguarde a linha A/);
});
test('poor or absent GPS cannot pretend progress or boarding; deviations are detected',()=>{
 const stage=activeWalkingStage(plan,state('waiting'));
 const bad=walkingProgress(stage,gps(b,95));assert.equal(bad.arrived,false);assert.equal(bad.good,false);
 assert.equal(walkingText(stage,walkingProgress(stage,null),false).detail,'Aguardando GPS…');
 assert.equal(walkingProgress(stage,gps(p(80,110))).offRoute,true);
});
test('approximate walking is labeled and multipolylines are not joined across gaps',()=>{
 const stage=activeWalkingStage({...plan,walkRoutes:{}},state('waiting'));
 assert.equal(stage.route.approximate,true);assert.match(walkingText(stage,walkingProgress(stage,gps(p(50))),true).detail,/Aprox\./);
 assert.equal(walkLines([[c(a),c(b)],[c(t),c(n)]]).length,2);
});
test('course uses real direction only from reliable moving GPS',()=>{
 assert.equal(passengerHeading(null,gps(a,8,90,1.2)),90);
 assert.equal(passengerHeading(null,gps(a,8,90,0)),null);
 assert.ok(Math.abs(passengerHeading(gps(a),gps(p(60)))-90)<.1);
 assert.equal(passengerHeading(gps(a),gps(p(2))),null);
});

import {createPassengerCourse,createPassengerMotion,routeGuidance,busNavigation,headingDelta,cameraWorldOffset,cameraLeadPixels} from '../src/journey-live-navigation.js';
const at=(point,t,accuracy=5,heading=null,speed=null)=>({...gps(point,accuracy,heading,speed),timestamp:t});
test('moving course agrees with displacement, stops at rest, rejects poor and old fixes, wraps north',()=>{
 const t=Date.now(),tracker=createPassengerCourse();
 assert.equal(tracker.update(at(a,t,5,90,1.2),t),90);
 assert.ok(Math.abs(tracker.update(at(p(20),t+4000,5,270,4),t+4000)-90)<1);
 assert.equal(tracker.update(at(p(20),t+5000,5,270,0),t+5000),90);
 assert.equal(tracker.update(at(p(20),t+6600,5,270,0),t+6600),null);
 assert.equal(tracker.update(at(p(20),t+7000,90,180,3),t+7000),null);
 assert.equal(tracker.update(at(a,t,5,90,3),t+20000),null);
 const n=createPassengerCourse();n.update(at(a,t,5,358,1.3),t);
 const h=n.update(at(p(0,1),t+1000,5,2,1.3),t+1000);
 assert.ok(Math.abs(headingDelta(0,h))<5);
});
test('course expires even without an explicit stationary sensor speed',()=>{
 const t=Date.now(),tracker=createPassengerCourse();
 tracker.update(at(a,t,5,90,2),t);
 assert.equal(tracker.update(at(a,t+8000,5,null,null),t+8000),null);
});
test('verified L-shaped route produces right/left hints and forward bearing without inventing GPS',()=>{
 const path=[[c(a),c(p(0,100)),c(p(100,100))]];
 const g=routeGuidance(path,gps(p(0,40),5));
 assert.ok(Math.abs(headingDelta(g.bearing,0))<3);assert.equal(g.turn.kind,'right');assert.ok(Math.abs(g.turn.meters-60)<5);
 assert.equal(routeGuidance(path,gps(p(50,40),5)),null);
 assert.equal(routeGuidance(path,gps(p(0,40),90)),null);
 assert.equal(routeGuidance(path,gps(p(0,40),5),{approximate:true}),null);
});
test('continuous bus progress respects the confirmed ordered stops and cannot jump through a loop',()=>{
 const q=p(100,100),r=p(0,100),e=p(0,12),z=p(-100,12);
 const leg={stops:[a,b,q,r,e,z],points:[a,p(100),b,q,r,e,z].map(c)};
 const state={phase:'riding',last:0,gpsFresh:true};
 const g=busNavigation(leg,state,gps(p(30,2),5));
 assert.ok(g.along<40);assert.equal(g.next,b);assert.ok(g.nextMeters>150);
 assert.equal(busNavigation(leg,{...state,gpsFresh:false},gps(p(30,2),5)),null);
 assert.equal(busNavigation({...leg,approximate:true},state,gps(p(30,2),5)),null);
});
test('camera look-ahead follows true north/east and disappears when heading is unknown or free',()=>{
 const lead=cameraLeadPixels(500,90);
 assert.equal(lead,90);assert.equal(cameraLeadPixels(500,null),0);assert.equal(cameraLeadPixels(500,90,false),0);
 const east=cameraWorldOffset(90,lead),north=cameraWorldOffset(0,lead);
 assert.ok(Math.abs(east[0]-90)<.001&&Math.abs(east[1])<.001);
 assert.deepEqual(north,[0,-90]);
});
test('straight line fallback stays untraversed; only an actual route can produce walked progress',()=>{
 const stage=activeWalkingStage({...plan,walkRoutes:{}},state('waiting'));
 const result=walkingProgress(stage,gps(p(50),5));
 assert.equal(result.passed.length,0);assert.equal(result.approximate,true);assert.equal(result.meters,150);
});

test('visual motion interpolates position and shortest heading arc without extrapolating',()=>{
 const t=Date.now(),motion=createPassengerMotion();
 const a0=at(a,t,5,358,4),b0=at(p(20),t+1000,5,2,4);
 motion.update(a0,358,0);assert.deepEqual(motion.update(b0,2,1000).point,c(a));
 const half=motion.sample(1400);assert.ok(half.point[1]>p(10).lon&&half.point[1]<p(15).lon);assert.ok(Math.abs(headingDelta(0,half.heading))<1);
 assert.deepEqual(motion.sample(1800).point,c(p(20)));assert.deepEqual(motion.sample(3000).point,c(p(20)));
 const old=motion.update(a0,180,3000);assert.deepEqual(old.point,c(p(20)));assert.equal(old.heading,2);
});
test('visual motion retargets from current display, filters stationary drift, and resets',()=>{
 const t=Date.now(),motion=createPassengerMotion();
 motion.update(at(a,t,5,90,4),90,0);
 motion.update(at(p(20),t+1000,5,90,4),90,1000);
 const shown=motion.sample(1150);
 assert.deepEqual(motion.update(at(p(30),t+1200,5,90,4),90,1150).point,shown.point);
 assert.deepEqual(motion.sample(1850).point,c(p(30)));
 motion.update(at(p(31),t+2200,5,null,0),null,2000);assert.deepEqual(motion.target(),c(p(30)));
 assert.equal(motion.sample(2100).heading,null);
 motion.reset();assert.equal(motion.sample(2200),null);
});

test('ordinary route stops stay aligned without a traffic module; distant stops remain at their original coordinates',async()=>{
 const {snapStopToRoute}=await import('../src/journey-live-navigation.js');
 const path=[c(a),c(b)];
 const near=c(p(100,10)),far=c(p(100,50));
 assert.ok(Math.abs(snapStopToRoute(near,path)[0]-a.lat)<1e-9);
 assert.deepEqual(snapStopToRoute(far,path),far);
 assert.deepEqual(snapStopToRoute(near,[]),near);
});

test('local tangent stays aligned before a right-angle curve and overrides faulty phone course on the itinerary',async()=>{
 const {navigationPose}=await import('../src/journey-live-navigation.js');
 const path=[c(a),c(p(0,100)),c(p(100,100))],position=gps(p(4,95),8,90,5);
 const g=routeGuidance(path,position);
 assert.ok(Math.abs(headingDelta(g.bearing,0))<1); // not the eastbound look-ahead chord
 const pose=navigationPose(position,90,g);
 assert.ok(Math.abs(headingDelta(pose.heading,0))<1);
 assert.ok(Math.abs(pose.point[1]-a.lon)<1e-8);
 assert.equal(position.coords.longitude,p(4,95).lon); // never alter the native GPS
 const after=routeGuidance(path,gps(p(20,100),8));assert.ok(Math.abs(headingDelta(after.bearing,90))<1);
 const off=gps(p(80,30),5,180,4);assert.equal(routeGuidance(path,off),null);
 assert.equal(navigationPose(off,180,null).heading,180);
 const bad=gps(p(0,10),90);assert.equal(navigationPose(bad,null,g).heading,null);
});
