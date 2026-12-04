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
