import test from 'node:test';
import assert from 'node:assert/strict';
import {incidents,match,remaining,unpack} from '../src/traffic.js';
import {tomtom} from '../src/traffic-ui.js';
const points=[[-23.5,-46.62],[-23.5,-46.61],[-23.5,-46.60]];
const leg={line:'477P-10',points,stops:points.map(([lat,lon])=>({lat,lon}))};
const event={id:'1',points:points.slice(0,2)};
test('matches same direction once',()=>assert.equal(match([leg],[event,event]).length,1));
test('opposite, crossing and parallel road excluded',()=>{
 for(const points of [[...event.points].reverse(),[[-23.501,-46.615],[-23.499,-46.615]],event.points.map(([a,b])=>[a+.001,b])])
 assert.deepEqual(match([leg],[{...event,points}]),[]);
});
test('only remaining stops, legs and transfers',()=>{
 const plan={legs:[leg,{...leg,line:'4372-10'}]};
 const rest=remaining(plan,{active:true,phase:'riding',legIndex:0,last:1});
 assert.deepEqual(match(rest,[event]).map(x=>x.line),['4372-10']);
 assert.equal(remaining(plan,{active:true,phase:'walking'}).length,0);
});
test('point is uncertain and expired reports removed',()=>{
 const item={geometry:{type:'Point',coordinates:[-46.615,-23.5]},properties:{iconCategory:'accident'}};
 assert.equal(match([leg],incidents({incidents:[item]}))[0].point,true);
 item.properties.endTime='2020-01-01T00:00:00Z';
 assert.deepEqual(incidents({incidents:[item]}),[]);
});
test('key only in header, area in longitude latitude order',async()=>{
 await tomtom({request:async r=>{
 assert.equal(r.headers['TomTom-Api-Key'],'private');
 assert.equal(r.headers['Accept-Language'],'en-GB');
 assert.match(r.headers.Attributes,/\bdelayInSeconds\b/);assert.doesNotMatch(r.headers.Attributes,/\bdelay\b/);
 assert.ok(!r.url.includes('private'));assert.match(r.url,/bbox=-46\..*,-23\./);
 return {status:200,data:{incidents:[]}};
 }},'private',[leg]);
});
test('KMZ deflate and invalid input',async()=>{
 assert.match(await unpack('UEsDBBQAAAAIANiTkF2/SOU1cQAAAKQAAAAHAAAAZG9jLmttbE2OUQqDMBBEr+IB1KW2Sj+GPUE/CvUCIS7tErMpSe5P0f7kb94wDA8h7ozn7rxElwPDXBRepVQBnRmbFJ/1WzUZ3/u5C5E+oLbFQ01eNau9GT6lvKm5KoWH2zIuUz9M13HuTrj8AdTOQO0BNTZ06P0AUEsBAhQDFAAAAAgA2JOQXb9I5TVxAAAApAAAAAcAAAAAAAAAAAAAAIABAAAAAGRvYy5rbWxQSwUGAAAAAAEAAQA1AAAAlgAAAAAA'),/8,5 km/);
 await assert.rejects(unpack('AAAA'));
});

test('Orbis v2 schema uses delayInSeconds and keeps geographic incidents and Portuguese labels',async()=>{
 const item={geometry:{type:'LineString',coordinates:[[-46.62,-23.5],[-46.61,-23.5]]},properties:{id:'jam1',iconCategory:'jam',from:'Rua Exemplo',delayInSeconds:185,delay:999,events:[{description:'Traffic jam'}]}};
 const closure={...item,properties:{id:'closure1',iconCategory:'roadClosed',delayInSeconds:null}};
 const rows=await tomtom({request:async r=>{
  const attrs=r.headers.Attributes;
  assert.ok(attrs.includes('delayInSeconds'));assert.doesNotMatch(attrs,/\bdelay\b/);
  return {status:200,data:{incidents:[item,closure]}};
 }},'private',[leg]);
 assert.equal(rows.length,2);assert.equal(rows[0].delay,185);assert.equal(rows[0].label,'Congestionamento · Rua Exemplo');assert.match(rows[0].description,/4 min/);
 assert.equal(rows[1].label,'Interdição');assert.equal(rows[1].description,'');assert.deepEqual(rows[0].points,points.slice(0,2));assert.equal(match([leg],rows).length,2);
});
test('passes Retry-After from the real HTTP response to connection policy',async()=>{
 await assert.rejects(tomtom({request:async()=>({status:429,headers:{'Retry-After':'1200'}})},'private',[leg]),{status:429,retryAfter:'1200'});
});
