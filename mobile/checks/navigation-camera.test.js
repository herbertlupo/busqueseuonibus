import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as nav from '../src/journey-live-navigation.js';
const source=readFileSync(new URL('../scripts/prepare.py',import.meta.url),'utf8');
const code=source.slice(source.indexOf('let journeyFocus=new Map();'),source.indexOf("\n'''\np.write_text(redesign_app"));
const pt=(x,y=0,name='Ponto')=>({lat:-23.5+y/111200,lon:-46.62+x/102000,name,id:name});
const coords=p=>[p.lat,p.lon],a=pt(0,0,'Origem'),b=pt(0,150,'Ponto de embarque'),c=pt(200,150,'Próxima parada'),d=pt(400,150,'Desembarque');
const plan={origin:a,dest:d,legs:[{line:'477P-10',from:b,to:d,stops:[b,c,d],points:[b,c,d].map(coords),color:'#006633'}],walkRoutes:{'walk-start':{points:[[a,b].map(coords)],meters:150,minutes:2,approximate:false}}};
const state=(phase,extra={})=>({active:true,phase,legIndex:0,last:0,remaining:2,gpsFresh:true,manualBoarded:true,plan,...extra});
function harness(animated=false){
 const fields=new Map(),events=new Map(),domEvents=new Map(),layers=[],headings=[],pans=[];
 const classes=new Set(['show-route','trip-live-view']);
 const root={classList:{contains:k=>classes.has(k),toggle(k,v){if(v)classes.add(k);else classes.delete(k);},remove:k=>classes.delete(k)},addEventListener(){},dispatchEvent(){}};
 const $=id=>id==='explore'?root:fields.get(id)||fields.set(id,{hidden:true,dataset:{},setAttribute(k,v){this[k]=v;},scrollIntoView(){}}).get(id);
 const item=(points,style={})=>({points,style,addTo(){layers.push(this);return this;},bindTooltip(){return this;},on(){return this;},setStyle(s){Object.assign(this.style,s);return this;},setRadius(){return this;},setLatLngs(p){this.points=p;return this;},setLatLng(p){this.points=p;return this;},setIcon(i){this.style.icon=i;return this;},update(){return this;},options:style,getLatLng(){return this.points;}});
 const pane={style:{}},group=()=>({addTo(){return this;},clearLayers(){}});
 let center=[a.lat,a.lon],bearing=0,zoom=17,clock=0,seq=0;const frames=new Map(),panOptions=[];
 const map={
  on(names,fn){names.split(' ').forEach(n=>events.set(n,fn));},getContainer(){return {addEventListener:(n,fn)=>domEvents.set(n,fn)};},getSize:()=>({x:390,y:500}),getZoom:()=>zoom,
  getCenter:()=>center,distance:(p,q)=>Math.hypot((p[0]-q[0])*111200,(p[1]-q[1])*102000),project:p=>({add:([x,y])=>[p[0]-y/111200,p[1]+x/102000]}),unproject:p=>p,
  invalidateSize(){},setView(p,z){center=p;zoom=z;pans.push(p);events.get('zoomstart')?.();},panTo(p,options){center=p;pans.push(p);panOptions.push(options);},
  setHeading(h){headings.push(h);if(!animated)bearing=nav.wrapHeading(-h);},getBearing:()=>bearing,stopHeadingUp(){headings.push(null);},setBearing(v){bearing=v;},
  getPane:()=>pane,createPane:()=>pane,touchGestures:{_stopRotateInertia(){}},fitBounds(){pans.push('overview');}
 };
 const window={BSO_LIVE_NAVIGATION:{...nav,reroute:async()=>{throw Error('fixture')}},dispatchEvent(){}};
 const context=vm.createContext({window,$,map,L:{svg:()=>({}),divIcon:o=>o,polyline:item,marker:item,circle:item,circleMarker:item,layerGroup:group,latLngBounds:()=>({extend(){},isValid:()=>true}),featureGroup:()=>({getBounds:()=>({isValid:()=>true})})},routeLayer:group(),stopLayer:group(),officialLayer:group(),start(){},notice(){},esc:s=>String(s),CustomEvent:class{},document:{},console,...(animated?{performance:{now:()=>clock},requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq;},cancelAnimationFrame:id=>frames.delete(id)}:{})});
 vm.runInContext(code,context);
 const gps=(p,dt=0,speed=1.2,heading=0,accuracy=5)=>({timestamp:Date.now()+dt,coords:{latitude:p.lat,longitude:p.lon,speed,heading,accuracy}});
 window.BSO_SHOW_TRIP(plan,true);
 return {window,context,map,fields,events,domEvents,headings,pans,gps,$,root,panOptions,frames,tick(t){clock=t;const pending=[...frames];frames.clear();for(const [,fn] of pending)fn(t);}};
}
test('actual generated camera leads north, then manual rotate/pinch/zoom stays free until explicit GPS return',()=>{
 const h=harness();h.window.BSO_TRIP_PROGRESS(state('waiting'));h.window.BSO_TRIP_LOCATION(h.gps(pt(0,25),0),true);
 assert.ok(h.map.getCenter()[0]>pt(0,25).lat);
 assert.equal(h.$('mapLocate')['aria-pressed'],'true');assert.equal(h.headings.at(-1),0);
 for(const evt of ['rotatestart','dragstart','zoomstart']){
  h.events.get(evt)();const count=h.pans.length;h.map.setBearing(123);
  h.window.BSO_TRIP_LOCATION(h.gps(pt(0,30),1000),false);
  assert.equal(h.pans.length,count);assert.equal(h.map.getBearing(),123);assert.equal(h.$('mapLocate')['aria-pressed'],'false');
  h.window.BSO_FOCUS_PASSENGER();assert.equal(h.$('mapLocate')['aria-pressed'],'true');
 }
 h.domEvents.get('touchstart')({touches:[{},{}]});assert.equal(h.$('mapLocate')['aria-pressed'],'false');
 h.window.BSO_FOCUS_PASSENGER();h.$('mapOverview').onclick();assert.equal(h.pans.at(-1),'overview');assert.equal(h.map.getBearing(),0);assert.equal(h.$('mapLocate')['aria-pressed'],'false');
});
test('actual generated navigation renders a live bus segment and forward arrow even with stopped GPS',()=>{
 const h=harness();h.window.BSO_TRIP_PROGRESS(state('riding'));h.window.BSO_TRIP_LOCATION(h.gps(pt(80,150),0,5,90),true);
 assert.equal(h.$('walkingNavTitle').textContent,'Próxima parada');assert.equal(h.$('walkingNavTarget').textContent,'Próxima parada');
 assert.match(h.$('walkingNavDetail').textContent,/477P-10 · 120 m/);
 const remaining=vm.runInContext('journeyLegLayers[0].base.points',h.context);assert.ok(Math.abs(remaining[0][0][1]-pt(80,150).lon)<1e-7);
 assert.ok(vm.runInContext('passengerDot.options.icon.html.includes("<svg")',h.context));
 h.window.BSO_TRIP_LOCATION(h.gps(pt(80,150),1000,0,270));assert.equal(vm.runInContext('passengerCourse',h.context),90);
 h.window.BSO_TRIP_LOCATION(h.gps(pt(80,150),2700,0,270));assert.equal(vm.runInContext('passengerCourse',h.context),null);
 assert.ok(vm.runInContext('passengerDot.options.icon.html.includes("<svg")',h.context));
 assert.equal(vm.runInContext('passengerDot.options.rotateWithView',h.context),false);
 assert.equal(vm.runInContext('passengerDot.options.rotation',h.context),0);
});
test('when real walking geometry is unavailable, the actual generated overlay hides the straight-line fallback',()=>{
 const h=harness();const bad={...plan,walkRoutes:{}};h.window.BSO_SHOW_TRIP(bad,true);h.window.BSO_TRIP_PROGRESS(state('waiting'));h.window.BSO_TRIP_LOCATION(h.gps(pt(0,25)),true);
 assert.match(h.$('walkingNavDetail').textContent,/caminho pelas ruas|não confirmado/);
 assert.equal(vm.runInContext('walkingPaint.remaining.points.length',h.context),0);
 assert.equal(vm.runInContext('journeyWalkLayers.find(w=>w.id==="walk-start").base.style.opacity',h.context),0);
});

test('actual generated camera animates straight GPS updates and cancels deferred panning immediately on free explore',()=>{
 const h=harness(true);h.window.BSO_TRIP_PROGRESS(state('waiting'));
 h.window.BSO_TRIP_LOCATION(h.gps(pt(0,25),0),true);
 const initial=h.pans.length;
 h.window.BSO_TRIP_LOCATION(h.gps(pt(0,45),1000));
 assert.equal(h.pans.length,initial+1);assert.equal(h.panOptions.at(-1).animate,true);
 assert.ok(Math.abs(vm.runInContext('passengerDot.points[0]',h.context)-pt(0,25).lat)<1e-8);
 h.tick(240);const mid=vm.runInContext('passengerDot.points[0]',h.context);assert.ok(mid>pt(0,25).lat&&mid<pt(0,45).lat);
 h.tick(850);assert.ok(Math.abs(vm.runInContext('passengerDot.points[0]',h.context)-pt(0,45).lat)<1e-8);
 h.window.BSO_TRIP_LOCATION(h.gps(pt(30,45),2000,4,90));
 const count=h.pans.length;assert.equal(h.headings.at(-1),90);
 h.tick(900);assert.equal(h.pans.length,count); // still rotating
 h.events.get('dragstart')();h.map.setBearing(270);h.tick(1000);
 assert.equal(h.pans.length,count);assert.equal(h.$('mapLocate')['aria-pressed'],'false');
 h.window.BSO_FOCUS_PASSENGER();assert.equal(h.$('mapLocate')['aria-pressed'],'true');assert.ok(h.pans.length>count);
});
test('duplicate fixes and identical native progress do not repaint route/stop layers',()=>{
 const h=harness();h.window.BSO_TRIP_PROGRESS(state('riding'));
 const fix=h.gps(pt(80,150),0,5,90);h.window.BSO_TRIP_LOCATION(fix,true);
 vm.runInContext('journeyDots.forEach(d=>{d.dot.setStyle=()=>{throw Error("unchanged stop style");};});journeyLegLayers.forEach(l=>{l.base.setLatLngs=()=>{throw Error("unchanged route");};});',h.context);
 const pans=h.pans.length;h.window.BSO_TRIP_LOCATION(fix);
 h.window.BSO_TRIP_PROGRESS(state('riding',{plan:JSON.parse(JSON.stringify(plan))}));
 assert.equal(h.pans.length,pans);
});
test('a completed turn releases animated pan, but inaccurate fixes do not drag the camera',()=>{
 const h=harness(true);h.window.BSO_TRIP_PROGRESS(state('waiting'));
 h.window.BSO_TRIP_LOCATION(h.gps(pt(0,25),0),true);
 const before=h.pans.length;
 h.window.BSO_TRIP_LOCATION(h.gps(pt(30,25),1000,4,90));
 h.tick(100);assert.equal(h.pans.length,before);
 h.map.setBearing(270);h.tick(200);
 assert.equal(h.pans.length,before+1);assert.equal(h.panOptions.at(-1).animate,true);
 const count=h.pans.length;
 h.window.BSO_TRIP_LOCATION(h.gps(pt(200,200),2000,4,180,90));h.tick(1000);
 assert.equal(h.pans.length,count);
 h.window.BSO_TRIP_LOCATION(null);assert.equal(h.frames.size,0);
});

test('actual generated arrow ignores sideways handset course while following bus route; manual rotate restores geographic arrow',()=>{
 const h=harness();h.window.BSO_TRIP_PROGRESS(state('riding'));
 h.window.BSO_TRIP_LOCATION(h.gps(pt(80,156),0,5,180,10),true);
 assert.ok(Math.abs(h.headings.at(-1)-90)<.1);
 assert.ok(Math.abs(vm.runInContext('passengerDot.points[0]',h.context)-pt(80,150).lat)<1e-8);
 assert.equal(vm.runInContext('passengerDot.options.rotateWithView',h.context),false);
 assert.equal(vm.runInContext('passengerDot.options.rotation',h.context),0);
 assert.ok(Math.abs(vm.runInContext('passengerPosition.coords.latitude',h.context)-pt(80,156).lat)<1e-8);
 h.events.get('dragstart')();h.map.setBearing(0);
 assert.equal(vm.runInContext('passengerDot.options.rotateWithView',h.context),true);
 assert.ok(Math.abs(vm.runInContext('passengerDot.options.rotation',h.context)-90)<.1);
 h.window.BSO_FOCUS_PASSENGER();assert.equal(vm.runInContext('passengerDot.options.rotation',h.context),0);
 assert.equal(vm.runInContext('passengerDot.options.rotateWithView',h.context),false);
});
test('off route with no reliable movement shows a dot; it does not invent a heading',()=>{
 const h=harness();h.window.BSO_TRIP_PROGRESS(state('riding'));
 h.window.BSO_TRIP_LOCATION(h.gps(pt(80,250),0,0,180,5),true);
 assert.ok(vm.runInContext('passengerDot.options.icon.html.includes("bso-passenger-dot")',h.context));
 assert.equal(vm.runInContext('passengerVisualHeading',h.context),null);
});
