import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';
const app=readFileSync(new URL('../../src/main/resources/static/app.js',import.meta.url),'utf8');
const context=vm.createContext({});
vm.runInContext(app.slice(app.indexOf('function repairTransitText('),app.indexOf('const esc ='))+app.slice(app.indexOf('function stopProvider('),app.indexOf('const stopIcon =')),context);
const stop=(id,source,lat,lon=0)=>({id,source,lat,lon,name:id});
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*111000;
test('nearby cross-provider stops share a pin, but same-provider or distant stops do not',()=>{
 const rows=[stop('1',undefined,0),stop('artesp:1','ARTESP',.00002),stop('2',undefined,.00003),stop('artesp:2','ARTESP',.001),stop('osasco:1','Osasco',0)];
 const groups=context.groupMapStops(rows,distance);
 assert.equal(groups.length,4);assert.equal(groups[0][0].id,'2');assert.equal(groups[0][1].id,'artesp:1');assert.equal(groups.flat().length,rows.length);
 assert.equal(context.groupMapStops([stop('1',undefined,0),stop('artesp:1','ARTESP',.0002)],distance).length,2);
 assert.equal(context.groupMapStops([stop('1',undefined,0),stop('2','SPTrans',0)],distance).length,2);
});
test('mojibake repaired without damaging valid names or stop identifiers',()=>{
 for(const [a,b] of [['JoÃ£o','João'],['SÃ£o Paulo','São Paulo'],['PraÃ§a da SÃ©','Praça da Sé'],['Vila Sônia','Vila Sônia'],['Ã‰den','Éden'],['Avenida â€“ Centro','Avenida – Centro']])assert.equal(context.repairTransitText(a),b);
 const p={id:'artesp:Ã£',name:'SÃ£o Paulo'};context.repairTransitPayload(p);assert.equal(p.id,'artesp:Ã£');assert.equal(p.name,'São Paulo');
});
