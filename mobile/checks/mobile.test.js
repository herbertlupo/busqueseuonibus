import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogApi,stopLines} from '../src/catalog.js';
import {makeLive} from '../src/live.js';
const c={lines:{L:{id:'L',code:'1234-10',name:'Praça Azul',color:'#123456'}},stops:{S:{id:'S',name:'Parada',lat:-23.5,lon:-46.6},'123':{id:'123',name:'Ponto',lat:-23.5,lon:-46.6}},trips:{T:['L','Centro','0','P','A']},byStop:{S:[['T',60]],'123':[['T',60]]},frequencies:{T:[[0,86400,600]]},services:{A:['20260101','20261231',1,1,1,1,1,1,1]},shapes:{P:[[-23.5,-46.6]]}};
test('catálogo: busca, pontos, rota, frequência',()=>{
 assert.equal(catalogApi(c,'/lines',{query:'praca'})[0].color,'#123456');
 assert.equal(catalogApi(c,'/stops/nearby',{lat:-23.5,lon:-46.6}).length,2);
 assert.equal(catalogApi(c,'/stops',{line:'L'}).length,2);
 assert.equal(catalogApi(c,'/stops',{line:'X'}).length,0);
 assert.equal(catalogApi(c,'/lines/L/route')[0].points.length,1);
 assert.equal(stopLines(c,'S',new Date('2026-11-30T12:00:00Z'))[0].headwayMinutes,10);
});
test('Olho Vivo: autenticação, deduplicação, cache, previsão verificada',async()=>{
 let requests=[],token='fake',clock=Date.parse('2026-11-30T12:00:00Z');
 const http={async request(o){requests.push(o);
 if(o.method==='POST')return {status:200,data:true};
 if(o.url.endsWith('/Posicao'))return {status:200,data:{hr:'09:00',l:[{c:'1234-10',lt0:'Centro',sl:1,vs:[{p:12,py:-23.5,px:-46.6,ta:'2026-11-30T11:59:30Z'}]}]}};
 return {status:200,data:{hr:'09:00',p:{cp:123,py:-23.5,px:-46.6,l:[{c:'1234-10',lt0:'Centro',sl:1,vs:[{p:12,t:'09:05',ta:'2026-11-30T11:59:30Z'}]}]}}};}};
 const live=makeLive(http,async()=>token,async()=>c,()=>clock);
 const [health,fleet]=await Promise.all([live.api('/status'),live.api('/vehicles',{line:'1234-10'})]);
 assert.equal(health.olhoVivo,'ONLINE');assert.equal(fleet.vehicles[0].prefix,'12');assert.equal(requests.length,2);
 assert.equal((await live.api('/stops/123/arrivals')).arrivals[0].time,'09:05');
 assert.equal((await live.api('/stops/S/arrivals')).status,'NO_VERIFIED_STOP');
 token='';assert.equal((await live.api('/status')).olhoVivo,'TOKEN_MISSING');
});
test('Olho Vivo: falhas e renovação de sessão',async()=>{
 let logins=0,reads=0;
 const live=makeLive({async request(o){if(o.method==='POST'){logins++;return {status:200,data:'true'};}return ++reads===1?{status:401}:{status:200,data:{hr:'09:00',l:[]}};}},async()=>'fake',async()=>c);
 assert.equal((await live.api('/status')).olhoVivo,'ONLINE');assert.equal(logins,2);
 const failed=makeLive({request:async()=>({status:200,data:false})},async()=>'fake',async()=>c);
 assert.equal((await failed.api('/status')).olhoVivo,'AUTH_FAILED');
});

test('destination nearby stops respect radius and requested limit',()=>{
 const copy=structuredClone(c);
 copy.stops.C={id:'C',name:'Third',lat:-23.501,lon:-46.6};
 copy.stops.D={id:'D',name:'Far',lat:-23.52,lon:-46.6};
 assert.equal(catalogApi(copy,'/stops/nearby',{lat:-23.5,lon:-46.6}).length,2);
 assert.deepEqual(catalogApi(copy,'/stops/nearby',{lat:-23.5,lon:-46.6,limit:12,radius:600}).map(s=>s.id),['123','S','C']);
 assert.equal(catalogApi(copy,'/stops/nearby',{lat:-23.5,lon:-46.6,limit:1,radius:600}).length,1);
 assert.throws(()=>catalogApi(copy,'/stops/nearby',{lat:100,lon:-46.6}));
});

test('route with stops keeps distinct patterns and ordered stop membership',()=>{
 const copy=structuredClone(c);copy.trips.U=['L','Bairro','1','P','A'];copy.stops.X={id:'X',lat:-23.52,lon:-46.6};copy.byStop={S:[['T',60,2]],'123':[['T',0,1]],X:[['U',0,1]]};
 const paths=catalogApi(copy,'/lines/L/route',{withStops:true});
 assert.deepEqual(paths.find(p=>p.direction==='0').stops.map(s=>s.id),['123','S']);assert.deepEqual(paths.find(p=>p.direction==='1').stops.map(s=>s.id),['X']);
});
