import test from 'node:test';
import assert from 'node:assert/strict';
import {duration,routeMarkup,journeyInspectionTarget,topSummary} from '../src/journey-view.js';
import {legGeometry} from '../src/journey-geometry.js';
test('duration formatting',()=>{assert.equal(duration(177),'2 h 57 min');assert.equal(duration(60),'1 h');assert.equal(duration(59),'59 min');assert.equal(duration(0),'0 min');});
test('shape clips to boarding and alighting',()=>{const points=[[-23.5,-46.6],[-23.501,-46.6],[-23.502,-46.6],[-23.503,-46.6]];const stops=points.slice(1,3).map(p=>({lat:p[0],lon:p[1]}));assert.deepEqual(legGeometry(points,stops),{points:points.slice(1,3),approximate:false});assert.equal(legGeometry(null,stops).approximate,true);});
test('journey displays duration and safe text',()=>{const a={name:'<origem>'},b={name:'Destino'};const p={origin:a,dest:b,minutes:177,walkStart:150,walkEnd:150,walking:300,transfers:0,legs:[{line:'123',color:'#123456',destination:'Centro',from:a,to:b,minutes:170,wait:3,stops:[a,b]}]};const html=routeMarkup(p,0,Date.parse('2026-11-30T12:00:00Z'));assert.ok(html.includes('2 h 57 min'));assert.ok(html.includes('&lt;origem&gt;'));assert.ok(!html.includes('<origem>'));});

test('destination and exact alighting stop open distinct inspection targets',()=>{
 const a={id:'A',name:'Embarque',lat:-23.5,lon:-46.6},b={id:'B',name:'Desembarque',lat:-23.51,lon:-46.61},d={name:'Destino',lat:-23.512,lon:-46.612};
 const p={origin:a,dest:d,minutes:25,walkStart:0,walkEnd:200,walking:200,transfers:0,legs:[{line:'5106-21',destination:'Água Espraiada',from:a,to:b,minutes:20,wait:2,stops:[a,b]}]};
 assert.deepEqual(journeyInspectionTarget(p,'alight-0'),{point:b,stopId:'B'});
 assert.deepEqual(journeyInspectionTarget(p,'board-0'),{point:a,stopId:'A'});
 assert.deepEqual(journeyInspectionTarget(p,'dest'),{point:d,stopId:null});
 assert.equal(journeyInspectionTarget(p,'alight-2'),null);
 const html=routeMarkup(p,0,Date.parse('2026-11-30T12:00:00Z'));
 assert.match(html,/data-journey-inspect="alight-0"/);
 assert.match(html,/data-journey-inspect="board-0"/);
 assert.match(html,/data-journey-inspect="dest"/);
});

test('top itinerary summary omits boarding estimate label but details retain live status',()=>{const a={name:'Origem'},b={name:'Destino'},now=Date.parse('2026-11-30T12:00:00Z');const p={origin:a,dest:b,minutes:20,walkStart:0,walkEnd:0,walking:0,transfers:0,legs:[{line:'123',destination:'Centro',from:a,to:b,minutes:18,wait:2,waitSource:'live',stops:[a,b]}]};assert.doesNotMatch(topSummary(p,now),/Embarque ao vivo|journey-estimate-label/);assert.match(routeMarkup(p,0,now),/Embarque ao vivo/);});
