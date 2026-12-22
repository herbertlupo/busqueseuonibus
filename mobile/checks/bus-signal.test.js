import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const source=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
const realtime=readFileSync(new URL('../../src/main/resources/static/realtime.js',import.meta.url),'utf8');
const context=vm.createContext({});vm.runInContext(realtime,context);
vm.runInContext(source.slice(source.indexOf('function busSignalInfo('),source.indexOf('function signalSvg(')),context);
test('restore provider-specific GPS signal thresholds independently of polling',()=>{
 const now=Date.parse('2026-12-01T03:00:00Z');
 const state=(seconds,provider)=>context.busSignalInfo(new Date(now-seconds*1000).toISOString(),now,false,provider).state;
 for(const [provider,green,yellow] of [['ARTESP',45,90],['SPTrans',90,180]]) {
 assert.equal(state(green,provider),'ok');assert.equal(state(green+1,provider),'warn');assert.equal(state(yellow,provider),'warn');assert.equal(state(yellow+1,provider),'bad');
 }
 assert.equal(context.busSignalInfo('',now,false,'ARTESP').state,'bad');
 assert.match(source,/setInterval\(refreshRegional,5000\)/);
});

test('vehicle popup retains only line, destination and GPS freshness for both networks',()=>{
 const popup=vm.createContext({esc:s=>String(s),ageLabel:s=>s+' s atrás'});
 vm.runInContext(source.slice(source.indexOf('function vehiclePopup('),source.indexOf('\n}',source.indexOf('function vehiclePopup('))+2),popup);
 for(const v of [{source:'ARTESP',provider:'EMTU_NOXXONSAT'},{source:'ARTESP'},{source:'SPTrans'}]){
  const html=popup.vehiclePopup({...v,line:'380',destination:'Jardim Guacuri',prefix:'12345',capturedAt:'2026-12-03T14:48:00Z'},{label:'Atualizado',age:10});
  assert.match(html,/>Atualizado · 10 s atrás</);
  assert.match(html,/380/);assert.match(html,/Jardim Guacuri/);
  assert.doesNotMatch(html,/GPS do veículo:|Prefixo|12345|Fonte:|ccm\.artesp|2026-12-03/);
 }
});

test('regional arrival signal represents recent GPS, not timetable or a falsely expired countdown',()=>{
 const now=Date.parse('2026-12-17T22:31:00Z'),v={source:'ARTESP',capturedAt:new Date(now-15000).toISOString(),estimateMethod:'GPS_AVERAGE',remainingMeters:80};
 vm.runInContext(source.slice(source.indexOf('function regionalSignalInfo('),source.indexOf('function arrivalKey(')),context);
 assert.equal(context.regionalSignalInfo(v,now).state,'ok');assert.match(context.regionalSignalInfo(v,now).label,/estimativa inicial/);
 assert.equal(context.regionalSignalInfo({...v,held:true},now).state,'warn');
 assert.equal(context.regionalArrivalDisplay(v,now-1000,context.regionalSignalInfo(v,now),now).kind,'uncertain');
 assert.equal(context.regionalArrivalDisplay({...v,atStop:true},now,context.regionalSignalInfo(v,now),now).minutes,0);
 const view=vm.createContext({esc:s=>String(s),time:()=> '19:45'});vm.runInContext(realtime,view);
 vm.runInContext(source.slice(source.indexOf('function busSignalInfo('),source.indexOf('function arrivalKey('))+source.slice(source.indexOf('function nearbyArrivalHtml('),source.indexOf('async function refreshNearbyArrivals(')),view);
 const scheduled={source:'ARTESP',scheduled:true,code:'086',destination:'Lapa',etaAt:new Date(now+120000).toISOString()};
 const html=view.nearbyArrivalHtml({source:'ARTESP',arrivals:[scheduled,{...v,prefix:'1',code:'263',destination:'Vila Yara',etaAt:new Date(now+420000).toISOString()}]},now);
 assert.ok(html.indexOf('263')<html.indexOf('086'));assert.match(html,/confidence-ok[^>]*>\s*<svg/);
 assert.match(html,/confidence-scheduled[^>]*>19:45<\/b>/);assert.match(html,/Programado · sem GPS/);assert.doesNotMatch(html,/>2 min</);
});

test('main arrival panel places live GPS before a separate neutral timetable',()=>{
 const now=Date.now(),panel={innerHTML:'',hidden:false,contains:()=>false},s={id:'artesp:1'},live={source:'ARTESP',code:'263',destination:'Vila Yara',prefix:'1',estimated:true,estimateMethod:'GPS_MOVEMENT',capturedAt:new Date(now-1000).toISOString(),etaAt:new Date(now+420000).toISOString()},schedule={source:'ARTESP',code:'086',destination:'Lapa',scheduled:true,etaAt:new Date(now+120000).toISOString()};
 const view=vm.createContext({$:()=>panel,arrivalSnapshot:{seq:1,data:{status:'ONLINE',arrivals:[schedule,live]},referenceAt:null,failed:false},selectedStop:s,detailSeq:1,statusText:{},esc:s=>String(s),time:()=> '19:45',arrivalRoute:null,vehicleDistanceToStop:()=>null,hasRegionalStop:()=>true,stopMembers:()=>[s],stopProvider:()=> 'EMTU',stopLineColors:new Map(),selectedLine:null,document:{activeElement:null}});
 vm.runInContext(realtime,view);
 vm.runInContext(source.slice(source.indexOf('function busSignalInfo('),source.indexOf('function clearArrivalRoute('))+source.slice(source.indexOf('function renderArrivals('),source.indexOf('function mergeStopArrivals(')),view);
 view.renderArrivals();
 assert.ok(panel.innerHTML.indexOf('263')<panel.innerHTML.indexOf('Horários programados'));
 assert.match(panel.innerHTML,/<span class="eta eta-ok"[^>]*><span class="eta-value"><b>7<\/b><small>min<\/small><\/span><span class="eta-signal"><svg/);
 assert.match(panel.innerHTML,/<span class="eta eta-scheduled"[^>]*><span class="eta-value"><b>19:45<\/b><\/span><span class="eta-signal"><\/span>/);
});

test('Agha Riza arrivals show each route once without losing a second physical bus with the same countdown',()=>{
 const now=Date.now(),panel={innerHTML:'',hidden:false,contains:()=>false},s={id:'123',name:'Agha Riza'},chosen=[];
 const bus=(code,prefix,minutes,extra={})=>({source:'SPTrans',code,prefix,direction:1,destination:code==='675A-10'?'Metrô São Judas':'Term. Água Espraiada',estimated:true,estimateMethod:'GPS_MOVEMENT',capturedAt:new Date(now-1000).toISOString(),etaAt:new Date(now+minutes*60000-15000).toISOString(),...extra});
 const arrivals=[bus('675A-10','071234',2),bus('675A-10',71234,2),bus('675A-10','71235',2),bus('5106-21','61234',8),bus('5106-21','61235',8),bus('5106-21','61236',11),bus('5106-21','61236',11),bus('675A-10','71236',13,{direction:2,destination:'Outro sentido'})];
 const favorite={},escape=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;');
 const view=vm.createContext({$:id=>id==='favoriteStop'?favorite:panel,arrivalSnapshot:{seq:1,data:{status:'ONLINE',arrivals},referenceAt:null,failed:false},selectedStop:s,detailSeq:1,statusText:{},esc:escape,time:()=> '08:24',arrivalRoute:null,vehicleDistanceToStop:()=>null,hasRegionalStop:()=>false,stopMembers:()=>[s],stopProvider:()=> 'SPTrans',stopLineColors:new Map(),selectedLine:null,document:{activeElement:null},renderFavorites(){},showArrivalRoute:v=>chosen.push(v)});
 vm.runInContext(realtime,view);
 vm.runInContext(source.slice(source.indexOf('function busSignalInfo('),source.indexOf('function clearArrivalRoute('))+source.slice(source.indexOf('function renderArrivals('),source.indexOf('function mergeStopArrivals('))+source.slice(source.indexOf('function bindStopActions('),source.indexOf('function clearRadar(')),view);
 view.renderArrivals();view.bindStopActions();
 const html=panel.innerHTML;
 assert.equal((html.match(/<div class="arrival-main"><b>5106-21<\/b>/g)||[]).length,1);
 assert.equal((html.match(/<div class="arrival-main"><b>675A-10<\/b>/g)||[]).length,2); // opposite direction is separate
 assert.equal((html.match(/class="arrival-time-option/g)||[]).length,3);
 assert.match(html,/Estimado · 2 ônibus/);assert.match(html,/Estimado · 3 ônibus/);
 const buttons=[...html.matchAll(/class="arrival-time-option[^"]*" data-arrival-key="([^"]+)"/g)];
 for(const [,key] of buttons)panel.onclick({target:{closest(selector){return selector==='[data-arrival-key]'?{dataset:{arrivalKey:key.replaceAll('&quot;','"').replaceAll('&amp;','&')}}:null;}}});
 assert.deepEqual(chosen.map(v=>v.prefix),['71235','61235','61236']);
 assert.equal(view.uniqueArrivals(arrivals).length,6);
});
