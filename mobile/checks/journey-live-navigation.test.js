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
