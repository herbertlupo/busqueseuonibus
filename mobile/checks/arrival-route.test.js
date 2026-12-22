import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const {arrivalRoutePaths,arrivalItineraryPaths,matchesArrivalVehicle,selectedDirectionPaths,vehicleMatchesSelectedLine,scheduledArrivalLine}=require('../../src/main/resources/static/realtime.js');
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

test('scheduled arrivals select the exact catalog line, source and direction at boarding stop',()=>{
 const a={scheduled:true,source:'ARTESP',catalogLineId:'artesp:380',code:'380',direction:'0',destination:'Jardim Guacuri'};
 const line={id:'artesp:380',source:'ARTESP',code:'380',direction:'0',destination:'Jd. Guacuri'};
 const other=[{...line,id:'artesp:other'},{...line,direction:'1'},{...line,source:'SPTrans'}];
 assert.equal(scheduledArrivalLine([...other,line],a),line);
 assert.equal(scheduledArrivalLine(other,a),null);
 assert.equal(scheduledArrivalLine([...other,line],{...a,catalogLineId:null}),null);
});
test('scheduled card invokes the same chooseLine action as lines at this stop, no prefix filter',async()=>{
 const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
 const stop={id:'artesp:S',lat:-23.6,lon:-46.6},selection={id:'S',members:[{id:'S'},stop]};
 const line={id:'artesp:380',code:'380',source:'ARTESP',direction:'0',destination:'Jardim Guacuri'};
 const calls=[];
 const c=vm.createContext({map:{},selectedStop:selection,detailSeq:1,routeSeq:0,stopMembers:s=>s.members,scheduledArrivalLine,
 api:async(path)=>{calls.push(path);return {stop,lines:[line]};},chooseLine:async(...args)=>calls.push(args),notice:()=>assert.fail('unexpected notice')});
 vm.runInContext(app.slice(app.indexOf('async function showScheduledArrival('),app.indexOf('async function showArrivalRoute(')),c);
 await c.showScheduledArrival({scheduled:true,source:'ARTESP',catalogLineId:line.id,code:line.code,direction:'0',destination:line.destination,boardingStopId:stop.id});
 assert.equal(calls[0],'/stops/artesp%3AS');assert.equal(calls[1][0],line);assert.equal(calls[1][1],false);assert.equal(calls[1][2],stop);
 assert.match(app,/if\(v\.scheduled===true\)return showScheduledArrival\(v\)/);
 assert.match(app,/const routeButton=!scheduled&&v\.prefix==null/);
 assert.match(app,/scheduled\?'Ver no mapa'/);
});

test('deduplicates physical vehicles across line and direction, retaining the newest GPS and distinct prefixes',()=>{
 const {uniqueVehicles,vehicleIdentity}=require('../../src/main/resources/static/realtime.js');
 const now=Date.parse('2026-12-08T19:00:00Z'),a={prefix:'123',line:'477P-10',direction:1,lat:-23.5,lon:-46.6,capturedAt:'2026-12-08T18:59:20Z'};
 const b={...a,line:'477P-21',direction:2,capturedAt:'2026-12-08T18:59:50Z'};
 const other={...b,prefix:'124'},regional={...b,source:'ARTESP'};
 assert.deepEqual(uniqueVehicles([b,a,other,regional,b],now),[b,other,regional]);
 assert.equal(vehicleIdentity(a),vehicleIdentity(b));
 assert.notEqual(vehicleIdentity(a),vehicleIdentity(regional));
});
test('vehicle search resolves the catalog id and preserves valid route geometry',()=>{
 const {catalogVehicleLine,validLinePaths}=require('../../src/main/resources/static/realtime.js');
 const v={line:'477P-10',prefix:'123'},line={id:'12345',code:'477P-10',source:'SPTrans'};
 assert.equal(catalogVehicleLine([{...line,source:'ARTESP'},line],v),line);
 const path={direction:'0',points};assert.deepEqual(validLinePaths([path,path,{direction:'1',points:[]}]),[path]);
});
test('search results are next to the input and GPS refresh never recenters an arrival vehicle',()=>{
 const html=readFileSync(new URL('../../src/main/resources/static/index.html',import.meta.url),'utf8'),app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
 assert.ok(html.indexOf('id="searchMap"')<html.indexOf('id="results"')&&html.indexOf('id="results"')<html.indexOf('id="nearbyStops"'));
 assert.match(app,/autoPan:false,keepInView:false/);
 const refresh=app.slice(app.indexOf('async function loadVehicles()'),app.indexOf('function addResult('));
 assert.doesNotMatch(refresh,/map\.(setView|panTo|fitBounds)\(/);
 assert.match(app,/cameraRevision===cameraAtStart/);
});

test('approach radar uses ordered road distance and excludes buses past the stop, wrong direction and stale GPS',()=>{
 const {approachPaths,approachingVehicle}=require('../../src/main/resources/static/realtime.js');
 const now=Date.parse('2026-12-08T19:00:00Z'),target={code:'477P-10',direction:1,prefix:'A',destination:'Centro'};
 const pts=[[-23.5,-46.6],[-23.5,-46.59],[-23.49,-46.59],[-23.49,-46.58]];
 const paths=approachPaths([{points:pts}],{lat:-23.49,lon:-46.59});
 const v={line:target.code,prefix:'B',direction:1,destination:'Centro',lat:-23.5,lon:-46.595,capturedAt:new Date(now).toISOString()};
 const a=approachingVehicle(target,v,paths,now);
 assert.ok(a.distance>1500&&a.distance<1700);assert.equal(a.selected,false);
 assert.equal(approachingVehicle(target,{...v,direction:2},paths,now),null);
 assert.equal(approachingVehicle(target,{...v,lat:-23.49,lon:-46.585},paths,now),null);
 assert.equal(approachingVehicle(target,{...v,capturedAt:new Date(now-181000).toISOString()},paths,now),null);
 assert.equal(approachingVehicle(target,{...v,lat:-23.52},paths,now),null);
 assert.equal(approachingVehicle(target,{...v,prefix:'A'},paths,now).selected,true);
});
test('ambiguous loop crossing does not fabricate a distance',()=>{
 const {approachProjection}=require('../../src/main/resources/static/realtime.js');
 const p=[[-23.5,-46.6],[-23.49,-46.6],[-23.49,-46.59],[-23.5,-46.59],[-23.5,-46.6]];
 assert.equal(approachProjection(p,{lat:-23.5,lon:-46.6}),null);
});

test('animated markers stop at a received GPS position and honor reduced motion',()=>{
 const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
 const source=app.slice(app.indexOf('function moveArrivalMarker('),app.indexOf('function clearVehicles('));
 let pos={lat:0,lng:0},callback;
 const marker={getLatLng:()=>pos,setLatLng:p=>{pos=Array.isArray(p)?{lat:p[0],lng:p[1]}:p;}};
 const ctx=vm.createContext({arrivalRoute:{},fleetFailed:false,vehicleInfo:()=>({state:'ok'}),window:{matchMedia:()=>({matches:false})},document:{visibilityState:'visible'},map:{distance:()=>100,hasLayer:()=>true},L:{latLng:(lat,lng)=>({lat,lng})},performance:{now:()=>0},requestAnimationFrame:f=>{callback=f;return 1;},cancelAnimationFrame(){}});
 vm.runInContext(source,ctx);const entry={marker};
 ctx.moveArrivalMarker(entry,{lat:1,lon:1});callback(300);assert.equal(pos.lat,.5);callback(600);assert.equal(pos.lat,1);assert.equal(pos.lng,1);assert.equal(entry.motionFrame,null);
 ctx.window.matchMedia=()=>({matches:true});ctx.moveArrivalMarker(entry,{lat:2,lon:2});assert.equal(pos.lat,2);
});

test('coincident distinct buses share a display group without being deleted',()=>{
 const {uniqueVehicles,vehiclePositionGroups}=require('../../src/main/resources/static/realtime.js');
 const a={prefix:' AB12 ',lat:-23.5,lon:-46.6,capturedAt:'2026-12-08T18:59:00Z'},b={...a,prefix:'AB12',capturedAt:'2026-12-08T18:59:30Z'},c={...b,prefix:'CD34'};
 const result=uniqueVehicles([a,b,c],Date.parse('2026-12-08T19:00:00Z'));
 assert.equal(result.length,2);assert.equal(result[0],b);assert.deepEqual(vehiclePositionGroups(result),[[b,c]]);
 assert.equal(vehiclePositionGroups([b,{...c,lat:-23.5001}]).length,2);
});
test('ingestion keeps newest assignment independently of route and direction',async()=>{
 const {deduplicateFleet}=await import('../src/vehicle-identity.js');
 const a={prefix:' 123 ',line:'A',direction:1,lat:-23.5,lon:-46.6,capturedAt:'2026-12-08T18:59:00Z'},b={...a,prefix:'123',line:'B',direction:2,capturedAt:'2026-12-08T18:59:30Z'};
 assert.deepEqual(deduplicateFleet([b,a,{...b,source:'ARTESP'}]),[b,{...b,source:'ARTESP'}]);
});

test('coincident map markers stay individually visible with visual offsets only',()=>{
 const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8'),rt=readFileSync(new URL('../../src/main/resources/static/realtime.js',import.meta.url),'utf8');
 const active=new Set(),layer={hasLayer:m=>active.has(m),removeLayer:m=>active.delete(m)};
 function marker(){return {addTo(){active.add(this);return this;},unbindTooltip(){this.label=null;return this;},bindTooltip(v){this.label=v;return this;},isPopupOpen(){return false;},setIcon(icon){this.icon=icon;},setLatLng(){assert.fail('GPS coordinates must not be changed by layout');}};}
 const a={prefix:'1',lat:-23.5,lon:-46.6},b={...a,prefix:'2'},ma=marker(),mb=marker();active.add(ma);active.add(mb);
 const ctx=vm.createContext({trackedVehicles:new Map(),vehicleLayer:layer,arrivalRoute:null,esc:s=>s,vehicleIcon:(v,offset)=>Array.from(offset)});
 vm.runInContext(rt+app.slice(app.indexOf('function syncVehiclePositions('),app.indexOf('function updateVehicleAppearance(')),ctx);
 ctx.trackedVehicles.set(ctx.vehicleIdentity(a),{vehicle:a,marker:ma});ctx.trackedVehicles.set(ctx.vehicleIdentity(b),{vehicle:b,marker:mb});
 ctx.syncVehiclePositions();assert.equal(active.size,2);assert.equal(ma.label,'1');assert.equal(mb.label,'2');assert.notDeepEqual(ma.icon,mb.icon);
 b.lat=-23.5002;ctx.syncVehiclePositions();assert.equal(active.size,2);assert.equal(ma.label,null);assert.deepEqual(ma.icon,[0,0]);
});

test('only SPTrans numeric prefixes normalize leading zeros; opaque provider IDs stay distinct',async()=>{
 const {uniqueVehicles,vehicleIdentity,uniqueArrivals}=require('../../src/main/resources/static/realtime.js');
 const {deduplicateFleet}=await import('../src/vehicle-identity.js');
 const ids=['00123','123','AB 12','AB12','ab12'],rows=ids.map(prefix=>({prefix,lat:-23.5,lon:-46.6,capturedAt:'2026-12-08T18:59:00Z',code:'477P-10',direction:1}));
 for(const source of ['SPTrans','ARTESP']){
  const scoped=rows.map(v=>({...v,source})),expected=source==='SPTrans'?ids.length-1:ids.length;
  assert.equal(new Set(scoped.map(vehicleIdentity)).size,expected);
  assert.equal(uniqueVehicles([...scoped,scoped[0]],Date.parse('2026-12-08T19:00:00Z')).length,expected);
  assert.equal(deduplicateFleet([...scoped,scoped[0]]).length,expected);
  assert.equal(uniqueArrivals([...scoped,scoped[0]]).length,expected);
 }
 assert.equal(matchesArrivalVehicle({code:'477P-10',prefix:'00123',direction:1},{line:'477P-10',prefix:123,direction:1}),true);
 assert.equal(matchesArrivalVehicle({source:'ARTESP',code:'477P-10',prefix:'00123',direction:1},{source:'ARTESP',line:'477P-10',prefix:123,direction:1}),false);
});
