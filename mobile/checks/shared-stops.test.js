import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
const rt=readFileSync(new URL('../../src/main/resources/static/realtime.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(rt+app.slice(app.indexOf('function repairTransitText('),app.indexOf('const esc ='))+app.slice(app.indexOf('function stopProvider('),app.indexOf('const stopIcon ='))+app.slice(app.indexOf('function arrivalKey('),app.indexOf('function clearArrivalRoute('))+app.slice(app.indexOf('function mergeStopArrivals('),app.indexOf('async function fetchStopArrivals(')),context);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*111000;
const physicalPins=(stops,distance)=>context.unifiedStops(stops,distance).map(stop=>({stop}));
test('one original icon per address, no conflicting street numbers merged',()=>{
 const a={id:'1',name:'Av. Moema, 399',lat:0,lon:0},b={id:'artesp:1',source:'ARTESP',name:'Avenida Moema 399',lat:.0001,lon:0},c={...a,id:'2',name:'Av Moema 401',lat:.00001};
 const pins=physicalPins([a,b,c],distance);assert.equal(pins.length,2);assert.equal(pins[0].stop.members.length,2);assert.equal(pins[1].stop.id,'2');
});
test('mixed arrivals deduplicate vehicles but keep distinct sources and all upcoming buses',()=>{
 const stop={id:'1'},regional={id:'artesp:1',source:'ARTESP'},v={code:'123',destination:'Centro',direction:1,prefix:'1',time:'12:00'};
 const merged=context.mergeStopArrivals([{stop,data:{status:'ONLINE',reference:'11:55',arrivals:[v,v]}},{stop:regional,data:{source:'ARTESP',status:'ONLINE',arrivals:[{...v,etaAt:'2026-12-02T15:01:00Z'}]}}]);
 assert.equal(merged.arrivals.length,2);assert.equal(merged.arrivals[1].boardingStopId,'artesp:1');
 const arrivals=[1,2,3,4,5].map(prefix=>({...v,prefix:String(prefix)}));
 const all=context.mergeStopArrivals([{stop,data:{status:'ONLINE',reference:'11:55',arrivals}}]);
 assert.equal(all.arrivals.length,5);
 assert.doesNotMatch(app,/limitArrivalRows|\.slice\(0,limit\)/);
});
test('mojibake repaired without damaging valid names or stop identifiers',()=>{
 for(const [a,b] of [['JoÃ£o','João'],['SÃ£o Paulo','São Paulo'],['PraÃ§a da SÃ©','Praça da Sé'],['Vila Sônia','Vila Sônia'],['Ã‰den','Éden'],['Avenida â€“ Centro','Avenida – Centro'],['aGua Espraiada','Água Espraiada'],['AGUA ESPRAIADA','Água Espraiada'],['Água Espraiada','Água Espraiada'],['PraçA da áRvore','Praça da Árvore'],['PraCa da aRvore','Praça da Árvore'],['São JoãO','São João'],['Metrô','Metrô']])assert.equal(context.repairTransitText(a),b);
 const p={id:'artesp:Ã£',name:'SÃ£o Paulo'};context.repairTransitPayload(p);assert.equal(p.id,'artesp:Ã£');assert.equal(p.name,'São Paulo');
});


test('cross-provider names differ and GPS is 12–20 metres apart',()=>{
 const a={id:'1',name:'Rua do Porto, 100',lat:0,lon:0},b={id:'artesp:9',source:'ARTESP',name:'R. do Porto',lat:.00017,lon:0};
 const pins=physicalPins([a,b],distance);assert.equal(pins.length,1);assert.equal(pins[0].stop.members.length,2);
 const c={...b,name:'Abrigo Jardim Azul',lat:.00011};assert.equal(physicalPins([a,c],distance).length,1);
});
test('different street, number or explicit opposite direction do not merge',()=>{
 const a={id:'1',name:'Rua do Porto, 100',description:'Sentido centro',lat:0,lon:0};
 for(const b of [{name:'Rua do Porto, 102'},{name:'Rua da Praia, 100'},{name:'Rua do Porto, 100',description:'Sentido bairro'}]){
  assert.equal(physicalPins([a,{id:'artesp:9',source:'ARTESP',lat:.00003,lon:0,...b}],distance).length,2);
 }
});
test('ambiguous candidates and transitive chains remain distinct',()=>{
 const a={id:'1',name:'Rua do Porto 100',lat:0,lon:0},b={id:'2',name:'Rua do Porto 102',lat:.00016,lon:0},c={id:'artesp:1',source:'ARTESP',name:'Abrigo',lat:.00008,lon:0};
 assert.equal(physicalPins([a,b,c],distance).length,3);
 const d={id:'artesp:2',source:'ARTESP',name:'Abrigo',lat:.00024,lon:0};
 assert.equal(physicalPins([a,c,d],distance).length,2);
});
test('journey surroundings use the same grouping and pass group to detail',()=>{
 const prepare=readFileSync(new URL('../scripts/prepare.py',import.meta.url),'utf8');
 assert.match(prepare,/const list=visualStopGroups\(seed\?/);
 assert.match(prepare,/showStop\(s\);\};el.append\(b\)/);
});

test('nearby markers with distinct street numbers or same provider are visually unified but retain boarding addresses',()=>{
 const a={id:'100',name:'R. Ribeiro Lacerda, 591',lat:-23.6,lon:-46.6},b={id:'101',name:'Rua Ribeiro Lacerda, 599',lat:-23.6,lon:-46.59990};
 const pins=context.mapStopMarkers([a,b],distance);
 assert.equal(pins.length,1);assert.equal(pins[0].stop.members.length,2);assert.equal(pins[0].stop.boardingGroups.length,2);
 assert.equal(context.boardingGroupId(pins[0].stop,'101'),'101');
 assert.equal(context.mapStopMarkers([a,{...b,lon:-46.5997}],distance).length,2);
});
test('visual grouping does not chain adjacent stops across a whole street',()=>{
 const stops=[0,.00018,.00036].map((lat,i)=>({id:String(i),name:'Rua Teste '+i,lat,lon:0}));
 assert.equal(context.mapStopMarkers(stops,distance).length,2);
});
test('opposite boarding locations stay distinct in arrivals even when sharing a marker',()=>{
 const a={id:'1',name:'Rua Teste 100'},b={id:'2',name:'Rua Teste 102'},v={code:'123',destination:'Centro',direction:1,prefix:'1',time:'12:00'};
 const result=context.mergeStopArrivals([{stop:a,boardingGroup:'1',data:{status:'ONLINE',arrivals:[v]}},{stop:b,boardingGroup:'2',data:{status:'ONLINE',arrivals:[v]}}]);
 assert.equal(result.arrivals.length,2);assert.notEqual(context.arrivalKey(result.arrivals[0]),context.arrivalKey(result.arrivals[1]));
 assert.equal(result.arrivals[1].boardingStopName,b.name);
});
