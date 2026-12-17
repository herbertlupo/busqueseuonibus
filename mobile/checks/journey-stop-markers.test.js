import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const prepare=readFileSync(new URL('../scripts/prepare.py',import.meta.url),'utf8');
test('selected itinerary displays only real intermediate stops and redraws without duplication',()=>{
 const dots=[],layers=[],opened=[];
 const routeLayer={clearLayers(){dots.length=0;layers.length=0}};
 const item=()=>({addTo(){layers.push(this);return this;},bindTooltip(label,options){this.label=label;this.tooltip=options;return this;},on(event,callback){(this.events||={})[event]=callback;return this;}});
 const panes={};const map={invalidateSize(){},fitBounds(){},getPane:n=>panes[n],createPane:n=>(panes[n]={style:{}})};
 const context=vm.createContext({window:{BSO_OPEN_JOURNEY_STOP:p=>{opened.push(p.id);return true;}},map,routeLayer,journeyFocus:null,journeyMapPlan:null,journeyLegLayers:[],journeyDots:[],tripMapState:null,
  $:()=>({classList:{contains:()=>true}}),notice(){},esc:s=>String(s),
  L:{polyline:item,marker:item,divIcon:x=>x,featureGroup:()=>({getBounds:()=>({isValid:()=>true})}),circleMarker:(coords,options)=>{const x={...item(),coords,options};dots.push(x);return x;}}});
 const start=prepare.indexOf('window.BSO_SHOW_TRIP =');
 const end=prepare.indexOf("\n'''",start);
 vm.runInContext(prepare.slice(start,end),context);
 const a={id:'A',lat:-23.5,lon:-46.6},b={id:'B',name:'Parada intermediária',lat:-23.51,lon:-46.61},c={id:'C',lat:-23.52,lon:-46.62};
 const plan={origin:a,dest:c,legs:[{line:'5106-21',from:a,to:c,stops:[a,b,{...b},{id:'bad',lat:999,lon:0},c],points:[[a.lat,a.lon],[b.lat,b.lon],[c.lat,c.lon]]}]};
 assert.equal(context.window.BSO_SHOW_TRIP(plan,true),true);
 assert.equal(dots.length,1);assert.deepEqual(Array.from(dots[0].coords),[b.lat,b.lon]);
 assert.equal(dots[0].options.fillColor,'#fff');assert.equal(dots[0].options.pane,'bsoJourneyStops');assert.equal(panes.bsoJourneyStops.style.zIndex,'410');assert.equal(dots[0].tooltip.permanent,false);
 assert.match(dots[0].label,/Parada intermediária · 5106-21/);
 dots[0].events.click();assert.deepEqual(opened,['B']);
 const markers=layers.filter(l=>l.events?.click&&l!==dots[0]);markers[0].events.click();markers[1].events.click();assert.deepEqual(opened,['B','A','C']);
 context.window.BSO_SHOW_TRIP(plan,true);assert.equal(dots.length,1);
});
