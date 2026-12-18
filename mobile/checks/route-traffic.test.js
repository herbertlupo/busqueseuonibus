import test from 'node:test';
import assert from 'node:assert/strict';
import {match,remaining,incidents} from '../src/traffic.js';
import {groupRouteAlerts,isNotifiable,createReadState,trafficSegments,segmentColor} from '../src/route-traffic.js';
const p=x=>[-23.5,-46.62+x/102000];
const leg={line:'477P-10',points:[p(0),p(500),p(1000)],stops:[p(0),p(500),p(1000)].map(([lat,lon])=>({lat,lon}))};
const event=(id,a,b,more={})=>({id,label:'Congestionamento',road:'Av. Teste',delay:240,points:[p(a),p(b)],...more});
const reports=(events,legs=[leg])=>groupRouteAlerts(match(legs,events));
test('200 raw incidents only count two distinct relevant active disruptions',()=>{
 const unrelated=Array.from({length:196},(_,i)=>event('other'+i,100,400,{points:[[-23.51,-46.62],[-23.51,-46.61]]}));
 const a=event('a',100,300),b=event('b',700,800,{label:'Acidente'});
 const rows=reports([...unrelated,a,a,b,b]);
 assert.equal(rows.length,2);assert.equal(rows.filter(r=>isNotifiable(r)).length,2);
});
test('actual overlap clips to 500 m, with route vertices and no geometry invented',()=>{
 const rows=reports([event('a',250,750)]);
 assert.equal(rows[0].affectedDistance,500);
 const segments=trafficSegments(rows);
 assert.equal(segments.length,1);
 assert.equal(segments[0].points.length,3);
 assert.ok(Math.abs(segments[0].points[0][1]-p(250)[1])<1e-10);
 assert.ok(Math.abs(segments[0].points.at(-1)[1]-p(750)[1])<1e-10);
 const point=reports([{...event('p',250,250),points:[p(250)],label:'Acidente'}]);
 assert.equal(point[0].point,true);assert.equal(point[0].affectedDistance,undefined);
 assert.equal(trafficSegments(point).length,0);assert.equal(isNotifiable(point[0]),false);
 const approximate=reports([event('a',250,750)],[{...leg,approximate:true}]);
 assert.equal(trafficSegments(approximate).length,0);
});
test('same incident crossing two bus lines counts once; contiguous speed reports group',()=>{
 const other={...leg,line:'4372-10'};
 const rows=reports([event('a',100,300),event('b',300,400)], [leg,other]);
 assert.equal(rows.length,1);assert.deepEqual(new Set(rows[0].lines),new Set(['477P-10','4372-10']));
 assert.deepEqual(rows[0].aliases,['a','b']);
});
test('highest severity wins overlapping stretch; base route unaffected',()=>{
 const rows=reports([event('jam',100,800),event('closed',300,600,{label:'Interdição'})]);
 const parts=trafficSegments(rows);
 assert.deepEqual(parts.map(x=>x.color),['#dc2626','#701a35','#dc2626']);
 assert.ok(Math.abs(parts[1].points[0][1]-p(300)[1])<1e-10);
 assert.ok(Math.abs(parts[1].points.at(-1)[1]-p(600)[1])<1e-10);
});
test('moderate speed only colors the route; speed zero has stopped color',()=>{
 const mild=reports([event('slow',100,300,{label:'Velocidade baixa',delay:undefined,speed:17})])[0];
 assert.equal(isNotifiable(mild),false);assert.equal(segmentColor(mild),'#eab308');
 const stopped=reports([event('stop',100,300,{label:'Velocidade baixa',delay:undefined,speed:0})])[0];
 assert.equal(isNotifiable(stopped),true);assert.equal(segmentColor(stopped),'#991b1b');
});
test('read state survives refresh and recreation, but severe escalation counts again',()=>{
 const items=new Map(),storage={getItem:k=>items.get(k),setItem:(k,v)=>items.set(k,v)};
 let row=reports([event('a',100,300)])[0];
 const state=createReadState(storage,()=>10000);assert.ok(state.unread(row));state.mark([row]);
 row=reports([event('a',120,310)])[0];
 assert.equal(createReadState(storage,()=>11000).unread(row),false);
 const escalated=reports([event('a',120,310,{label:'Interdição'})])[0];
 assert.equal(createReadState(storage,()=>11000).unread(escalated),true);
});
test('passed part, opposite direction, expired and stale incidents do not notify',()=>{
 const legs=remaining({legs:[leg]},{active:true,phase:'riding',legIndex:0,last:1});
 assert.deepEqual(reports([event('passed',100,300)],legs),[]);
 assert.deepEqual(reports([event('reverse',800,700)]),[]);
 const r=reports([event('recent',700,800)])[0];
 assert.equal(isNotifiable({...r,end:100},200),false);
 assert.equal(isNotifiable({...r,stale:true}),false);
});
test('provider delay retained and unknown severity not misrepresented',()=>{
 const rows=incidents({incidents:[{geometry:{type:'LineString',coordinates:[p(100).slice().reverse(),p(300).slice().reverse()]},properties:{id:'tt',iconCategory:6,delay:60}}]});
 const report=reports(rows)[0];assert.equal(report.delay,60);assert.equal(isNotifiable(report),false);
 assert.equal(segmentColor(report),'#eab308');
});
test('grouped adjacent traffic keeps the original severity of each stretch',()=>{
 const rows=reports([event('a',100,300,{label:'Velocidade baixa',speed:17,delay:undefined}),event('b',300,500,{label:'Velocidade baixa',speed:0,delay:undefined})]);
 assert.equal(rows.length,1);
 assert.deepEqual(trafficSegments(rows).map(x=>x.color),['#eab308','#991b1b']);
});

test('stops follow the color of the precise traffic stretch, with a normal/restored state',async()=>{
 const {snapStopToRoute,trafficColorAtStop,journeyStopStyle}=await import('../src/route-traffic.js');
 const row=reports([event('slow',100,400,{label:'Velocidade baixa',speed:17,delay:undefined})]);
 const segments=trafficSegments(row),raw=[p(250)[0]+.00009,p(250)[1]],snapped=snapStopToRoute(raw,leg.points);
 assert.ok(Math.abs(snapped[0]-p(250)[0])<1e-10);assert.notDeepEqual(snapped,raw);
 assert.equal(trafficColorAtStop(snapped,0,segments),'#eab308');
 assert.equal(trafficColorAtStop(p(700),0,segments),null);
 assert.equal(trafficColorAtStop(snapped,1,segments),null);
 assert.equal(trafficColorAtStop(snapped,0,[]),null);
 assert.equal(journeyStopStyle('#0088b0','#eab308').color,'#eab308');
 assert.equal(journeyStopStyle('#0088b0',null).color,'#0088b0');
 assert.equal(journeyStopStyle('#0088b0','#eab308',{passed:true}).color,'#71818a');
 assert.equal(journeyStopStyle('#0088b0','#eab308',{next:true}).fillColor,'#eab308');
});
test('remaining route keeps original leg index for stop colors after a transfer',async()=>{
 const {trafficColorAtStop}=await import('../src/route-traffic.js');
 const plan={legs:[leg,{...leg,line:'5106-21'}]};
 const legs=remaining(plan,{active:true,phase:'waiting',legIndex:1,last:0});
 const segments=trafficSegments(reports([event('slow',100,400)],legs));
 assert.equal(segments[0].leg,1);
 assert.equal(trafficColorAtStop(p(250),0,segments),null);
 assert.equal(trafficColorAtStop(p(250),1,segments),'#dc2626');
});
test('compact popup shows the tapped color, measured segment and actual delay only',async()=>{
 const {trafficPopupSummary}=await import('../src/route-traffic.js');
 const rows=reports([event('slow',100,300,{label:'Velocidade baixa',speed:17,delay:undefined}),event('stopped',300,500,{label:'Velocidade baixa',speed:0,delay:undefined})]);
 const segments=trafficSegments(rows);
 const data=segments.map(trafficPopupSummary);
 assert.deepEqual(data.map(x=>x.title),['Trânsito lento','Trânsito parado']);
 assert.match(data[0].detail,/^200 m$/);assert.match(data[1].detail,/200 m · 0 km\/h/);
 assert.ok(data[0].subtitle.includes('477P-10'));
});
