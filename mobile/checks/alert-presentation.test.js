import test from 'node:test';
import assert from 'node:assert/strict';
import {alertPresentation,alertStyle,groupOfficial,sortAlerts,pickMapAlerts} from '../src/alert-presentation.js';
const now=Date.parse('2026-12-17T10:00:00-03:00');
test('road alert separates title and location, preserves direction uncertainty',()=>{
 const d=alertPresentation({source:'TomTom',label:'Congestionamento · Av. Paulista',point:true,distance:1500},now);
 assert.equal(d.title,'Congestionamento');assert.match(d.subtitle,/Av\. Paulista · 1,5 km/);assert.equal(d.note,'Sentido incerto');assert.equal(d.tone,'warning');
});
test('planned official detour shows line, direction and date, without long source text',()=>{
 const d=alertPresentation({source:'SPTrans informativos',label:'Desvio de itinerário da linha 475M-10',lines:['475M-10'],description:'Ida: sem alteração. Volta: desvio.',status:'Programado',windows:[{start:now+2*86400000,end:now+2*86400000+3600000}]},now);
 assert.equal(d.title,'Desvio de itinerário');assert.equal(d.subtitle,'Linha 475M-10 · Volta');assert.equal(d.note,'19/12 às 10:00');
});
test('tentative road mention and GPS alert remain explicitly unconfirmed',()=>{
 const d=alertPresentation({source:'GPS BusqueSeuÔnibus',label:'Veículo fora do traçado cadastrado',line:'477P-10',status:'Possível desvio · não confirmado'},now);
 assert.equal(d.title,'Possível desvio');assert.equal(d.note,'Não confirmado');
 assert.match(alertPresentation({source:'CGE',label:'Alagamento transitável · RUA TESTE',possibleImpact:true},now).note,/Possível impacto/);
});
test('official notice grouping never collapses distinct floods or ARTESP incidents',()=>{
 const shared={source:'SPTrans informativos',url:'https://sptrans.com.br/notice',label:'Desvio'};
 const rows=[{...shared,id:'a',lines:['477P-10']},{...shared,id:'b',lines:['475M-10']},{id:'c',source:'CGE',url:'https://cge.example/'},{id:'d',source:'CGE',url:'https://cge.example/'}];
 const result=groupOfficial(rows);assert.equal(result.length,3);assert.deepEqual(result[0].lines,['477P-10','475M-10']);
});
test('active incidents before planned notices, danger before traffic',()=>{
 const rows=[{id:'jam',label:'Congestionamento'},{id:'future',label:'Interdição',status:'Programado'},{id:'blocked',label:'Interdição'}];
 assert.deepEqual(sortAlerts(rows,now).map(r=>r.id),['blocked','jam','future']);assert.equal(alertStyle(rows[2]).tone,'danger');
});
test('map decluttering retains high-priority markers and uses maximum count',()=>{
 const rows=[{id:'jam',label:'Congestionamento',at:[1,1]},{id:'block',label:'Interdição',at:[1,1]},{id:'work',label:'Obras',at:[2,2]},{id:'invalid',label:'Acidente',at:null}];
 const result=pickMapAlerts(rows,p=>({x:p[0]*40,y:p[1]*40}),2);assert.deepEqual(result.map(r=>r.id),['block','work']);
});
