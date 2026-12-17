import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
const rt=readFileSync(new URL('../../src/main/resources/static/realtime.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(rt+app.slice(app.indexOf('function repairTransitText('),app.indexOf('const esc ='))+app.slice(app.indexOf('function stopProvider('),app.indexOf('const stopIcon ='))+app.slice(app.indexOf('function arrivalKey('),app.indexOf('function clearArrivalRoute('))+app.slice(app.indexOf('function mergeStopArrivals('),app.indexOf('async function fetchStopArrivals(')),context);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*111000;
const physicalPins=(stops,distance)=>context.unifiedStops(stops,distance).map(stop=>({stop}));
test('one original icon per address, no conflicting street numbers merged',()=>{
 const a={id:'1',name:'Av. Moema, 399',lat:0,lon:0,headings:[0]},b={id:'artesp:1',source:'ARTESP',name:'Avenida Moema 399',lat:.0001,lon:0,headings:[0]},c={...a,id:'2',name:'Av Moema 401',lat:.00001};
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


test('cross-provider matching street and compatible direction can share a marker',()=>{
 const a={id:'1',name:'Rua do Porto, 100',lat:0,lon:0,headings:[0]},b={id:'artesp:9',source:'ARTESP',name:'R. do Porto',lat:.00009,lon:0,headings:[0]};
 const pins=physicalPins([a,b],distance);assert.equal(pins.length,1);assert.equal(pins[0].stop.members.length,2);
 const c={...b,name:'Abrigo Jardim Azul',lat:.00004};assert.equal(physicalPins([a,c],distance).length,1);
});
test('different street, number or explicit opposite direction do not merge',()=>{
 const a={id:'1',name:'Rua do Porto, 100',description:'Sentido centro',lat:0,lon:0};
 for(const b of [{name:'Rua do Porto, 102'},{name:'Rua da Praia, 100'},{name:'Rua do Porto, 100',description:'Sentido bairro'}]){
  assert.equal(physicalPins([a,{id:'artesp:9',source:'ARTESP',lat:.00003,lon:0,...b}],distance).length,2);
 }
});
test('ambiguous candidates and transitive chains remain distinct',()=>{
 const a={id:'1',name:'Rua do Porto 100',lat:0,lon:0,headings:[0]},b={id:'2',name:'Rua do Porto 102',lat:.00008,lon:0,headings:[0]},c={id:'artesp:1',source:'ARTESP',name:'Abrigo',lat:.00004,lon:0,headings:[0]};
 assert.equal(physicalPins([a,b,c],distance).length,3);
 const d={id:'artesp:2',source:'ARTESP',name:'Abrigo',lat:.00015,lon:0};
 assert.equal(physicalPins([a,c,d],distance).length,2);
});
test('journey surroundings use the same grouping and pass group to detail',()=>{
 const prepare=readFileSync(new URL('../scripts/prepare.py',import.meta.url),'utf8');
 assert.match(prepare,/const list=visualStopGroups\(seed\?/);
 assert.match(prepare,/showStop\(s\);\};el.append\(b\)/);
});


test('same-side duplicate is unified while opposite-side stop within 25 m stays visible',()=>{
 const a={id:'100',name:'R. Ribeiro Lacerda, 591',lat:-23.6,lon:-46.6,headings:[90]};
 const b={id:'artesp:101',source:'ARTESP',name:'Rua Ribeiro Lacerda 591',lat:-23.59998,lon:-46.59990,headings:[90]};
 const c={id:'102',name:'Rua Ribeiro Lacerda 591',lat:-23.59990,lon:-46.6,headings:[270]};
 const pins=context.mapStopMarkers([a,b,c],distance);
 assert.equal(pins.length,2);assert.equal(pins[0].stop.members.length,2);assert.equal(pins[1].stop.id,'102');
});
test('parallel but laterally separated stops remain distinct even with same address',()=>{
 const a={id:'1',name:'Rua Teste 100',lat:-23.5,lon:-46.6,headings:[90]};
 const b={...a,id:'artesp:2',source:'ARTESP',lat:-23.49991};
 assert.equal(context.mapStopMarkers([a,b],distance).length,2);
});
test('unknown direction cannot merge merely close addresses; coincident duplicate may merge',()=>{
 const a={id:'1',name:'Rua Teste 100',lat:0,lon:0},b={...a,id:'artesp:2',source:'ARTESP',lat:.00008};
 assert.equal(context.mapStopMarkers([a,b],distance).length,2);
 assert.equal(context.mapStopMarkers([a,{...b,lat:.00001}],distance).length,1);
 assert.equal(context.mapStopMarkers([a,{...b,lat:.00001,name:'Rua Teste 102'}],distance).length,2);
});
test('stale 25m favorite grouping is not retained when the opposite-side stop is re-evaluated',async()=>{
 const a={id:'1',name:'Rua Teste 100',lat:0,lon:0,headings:[0]},b={id:'2',name:'Rua Teste 101',lat:0,lon:.0001,headings:[180]};
 context.map={distance};context.api=async()=>[a,b];
 const resolved=await context.resolveStopGroup({...a,members:[a,b],boardingGroups:[{id:'1',members:[a]},{id:'2',members:[b]}]});
 assert.equal(resolved.members.length,1);assert.equal(resolved.members[0].id,'1');
});

test('same physical vehicle appearing in several route assignments is one arrival',()=>{
 const a={code:'123',prefix:' 12 ',direction:1,time:'12:10',capturedAt:'2026-12-08T14:55:00Z'},b={...a,prefix:'12',code:'456',direction:2,time:'12:12',capturedAt:'2026-12-08T14:56:00Z'};
 const data={status:'ONLINE',reference:'11:55',arrivals:[a,b,{...b,prefix:'13'}]};
 const result=context.mergeStopArrivals([{stop:{id:'1'},data}]);
 assert.equal(result.arrivals.length,2);assert.equal(result.arrivals[0].code,'456');
});

test('SPTrans address in the description matches EMTU with district, city and postcode',async()=>{
 const a={id:'100014324',name:'Parada 3 - Concórdia',description:'Av. Rangel Pestana, 2118 Ref.: R Joaquim Nabuco/ R Gomes Cardim',lat:-23.542006,lon:-46.614945,headings:[60]};
 const b={id:'artesp:8730',name:'Av. Rangel Pestana, 2118 - Brás, São Paulo - SP, 03002-000, Brasil',lat:-23.542087,lon:-46.615026,source:'ARTESP',headings:[60]};
 const pins=context.mapStopMarkers([b,a],distance);
 assert.equal(pins.length,1);
 assert.deepEqual(Array.from(pins[0].stop.members,s=>s.id),[a.id,b.id]);
 context.map={distance};context.api=async()=>[a,b];
 assert.equal((await context.resolveStopGroup(b)).members.length,2);
 vm.runInContext(app.slice(app.indexOf('function compactStopName('),app.indexOf('function isFavorite(')),context);
 assert.equal(context.compactStopName(b),'Av. Rangel Pestana, 2118');
 const other={...a,id:'z',lat:-23.55};
 assert.deepEqual(Array.from(context.savedStops([b,other,a]),s=>s.id),[a.id,other.id]);
 assert.equal(context.savedStops([b,other,a])[0].members.length,2);
});
test('numbered streets, platforms, sides and bearings remain distinct at a shared address',()=>{
 const a={id:'1',name:'Av. 9 de Julho, 120',lat:0,lon:0,headings:[0]};
 const b={id:'artesp:1',source:'ARTESP',name:'Avenida 9 de Julho, 120 - Bela Vista, São Paulo - SP, 01312-000, Brasil',lat:.00005,lon:0};
 const count=(first,second)=>context.mapStopMarkers([first,second],distance).length;
 assert.equal(count(a,b),1);
 assert.equal(count(a,{...b,name:b.name.replace('120 -','122 -')}),2);
 assert.equal(count(a,{...b,headings:[180]}),2);
 assert.equal(count(a,{...b,description:'Lado oposto'}),2);
 assert.equal(count({...a,description:'Plataforma A'},{...b,description:'Plataforma B'}),2);
 assert.equal(count({...a,description:'C/B'},{...b,description:'B/C'}),2);
 assert.equal(count(a,{...b,lat:.00029,headings:[0]}),2);
 assert.equal(count(a,{...b,id:'2',source:'SPTrans'}),2);
});
