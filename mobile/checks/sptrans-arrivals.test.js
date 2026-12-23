import test from 'node:test';import assert from 'node:assert/strict';
import {makeLive} from '../src/live.js';
import {gpsArrivals,officialRows} from '../src/sptrans-arrivals.js';
const now=Date.parse('2026-12-03T20:12:00Z'),id='123';
const c={stops:{[id]:{lat:-23.5,lon:-46.59}},byStop:{[id]:[['T',300]]},trips:{T:['L','Jardim Selma','0','S']},lines:{L:{code:'5106-21'}},shapes:{S:[[-23.5,-46.62],[-23.5,-46.59],[-23.5,-46.58]]}};
const v={p:12345,py:-23.5,px:-46.60,ta:new Date(now-30000).toISOString()},group={c:'5106-21',cl:321,sl:2,lt0:'JD. SELMA',vs:[v]};
test('recover official line prediction even when general stop endpoint returns no stop',async()=>{
 const calls=[];const live=makeLive({async request(o){calls.push(o.url);if(o.method==='POST')return {status:200,data:true};if(o.url.endsWith('/Posicao'))return {status:200,data:{hr:'17:12',l:[group]}};if(o.url.includes('/Previsao/Linha?'))return {status:200,data:{hr:'17:12',ps:[{cp:123,py:-23.5,px:-46.59,vs:[{...v,t:'17:18'}]}]}};return {status:200,data:{hr:'17:12',p:null}};}},async()=> 'fake',async()=>c,()=>now,{sleep:async()=>{}});
 const result=await live.api('/stops/123/arrivals',{recover:true});assert.equal(result.arrivals.length,1);assert.equal(result.arrivals[0].time,'17:18');assert.equal(result.arrivals[0].estimated,undefined);assert.ok(calls.some(x=>x.includes('/Previsao/Linha?')));
});
test('missing official prediction yields labeled GPS estimate; reject opposite, passed, stale and off-route positions',()=>{
 const rows=gpsArrivals(c,id,[group],new Map(),now);assert.equal(rows.length,1);assert.equal(rows[0].estimated,true);assert.equal(rows[0].gtfsDirection,'0');assert.equal(rows[0].direction,2);
 for(const g of [{...group,lt0:'Terminal Santo Amaro'},{...group,vs:[{...v,px:-46.588}]},{...group,vs:[{...v,py:-23.51}]},{...group,vs:[{...v,ta:new Date(now-151000).toISOString()}]}])assert.equal(gpsArrivals(c,id,[g],new Map(),now).length,0);
 assert.equal(gpsArrivals(c,id,[group],new Map(),now,rows).length,0);
});
test('wrong stop code or far coordinates are not accepted as official predictions',()=>{
 const root={hr:'17:12',ps:[{cp:124,py:-23.5,px:-46.59,vs:[{...v,t:'17:18'}]}]};
 assert.equal(officialRows(root,id,c.stops[id],new Set(['5106-21']),group).length,0);
 root.ps[0].cp=123;root.ps[0].py=-23.6;assert.equal(officialRows(root,id,c.stops[id],new Set(['5106-21']),group).length,0);
});
test('all stop prediction sources share a physical prefix, with fresh official prediction preferred',async()=>{
 const old={...v,p:'012345',ta:new Date(now-200000).toISOString(),t:'17:18'};
 const incoming={...v,p:12345,t:'17:15'},second={...v,p:12346,t:'17:15'};
 const fleet=[{...group,vs:[{...v,p:' 0012345 '},second]}];
 const live=makeLive({async request(o){
  const u=new URL(o.url);
  if(o.method==='POST')return {status:200,data:true};
  if(u.pathname.endsWith('/Posicao'))return {status:200,data:{l:fleet}};
  if(u.pathname.endsWith('/Previsao/Linha'))return {status:200,data:{hr:'17:12',ps:[{cp:123,py:-23.5,px:-46.59,vs:[incoming,second,{...incoming,p:'00012345'}]}]}};
  return {status:200,data:{hr:'17:12',p:{cp:123,py:-23.5,px:-46.59,l:[{...group,vs:[old,{...old,p:'12345'}]}]}}};
 }},async()=> 'fake',async()=>c,()=>now,{sleep:async()=>{}});
 const result=await live.api('/stops/123/arrivals',{recover:true});
 assert.equal(result.arrivals.length,2);
 assert.deepEqual(result.arrivals.map(x=>[x.prefix,x.time,x.estimated]),[['12345','17:15',undefined],['12346','17:15',undefined]]);
});
test('GPS fallback collapses prefix aliases across assignments, and lifts stale official data',()=>{
 const rows=gpsArrivals(c,id,[{...group,vs:[v,{...v,p:'00012345'},{...v,p:12346}]},{...group,cl:322,vs:[{...v,p:' 12345 '}]}],new Map(),now,
  [{code:group.c,prefix:'0012345',direction:2,capturedAt:new Date(now-200000).toISOString(),time:'17:18'}]);
 assert.equal(rows.length,2);assert.deepEqual(rows.map(x=>x.prefix),['12345','12346']);
 assert.equal(rows[0].etaAt,rows[1].etaAt);
});
test('the newest real position wins before projecting, even if an older duplicate is still approaching',()=>{
 const passed={...v,p:'0012345',px:-46.588,ta:new Date(now-5000).toISOString()};
 const other={...v,p:12346};
 const rows=gpsArrivals(c,id,[{...group,vs:[v,other]},{...group,cl:322,vs:[passed]}],new Map(),now);
 assert.deepEqual(rows.map(x=>x.prefix),['12346']);
 const reassigned={...group,c:'9999-10',cl:911,vs:[passed]};
 assert.deepEqual(gpsArrivals(c,id,[{...group,vs:[v,other]},reassigned],new Map(),now).map(x=>x.prefix),['12346']);
});

test('Agha Riza: a healthy stop prediction is authoritative for the line, even if the raw fleet has other prefixes and sl codes',async()=>{
 const clock='17:12',actual=[12345,12346,12347,12348].map((p,i)=>({...v,p,t:['17:17','17:31','17:41','17:55'][i]}));
 const official={...group,sl:1,cl:99,lt0:'JD. SELMA',vs:[...actual,{...actual[0],p:'0012345'}]},raw={...group,sl:2,cl:321,vs:[{...v,p:99991},{...v,p:99992}]},calls=[];
 const live=makeLive({async request(o){
  if(o.method==='POST')return {status:200,data:true};
  const path=new URL(o.url).pathname;calls.push(path);
  if(path.endsWith('/Posicao'))return {status:200,data:{hr:clock,l:[raw]}};
  if(path.endsWith('/Previsao/Parada'))return {status:200,data:{hr:clock,p:{cp:123,py:-23.5,px:-46.59,l:[official]}}};
  return {status:200,data:{hr:clock,ps:[]}};
 }},async()=> 'fake',async()=>c,()=>now,{sleep:async()=>{}});
 const result=await live.api('/stops/123/arrivals',{recover:true});
 assert.deepEqual(result.arrivals.map(r=>r.prefix),actual.map(r=>String(r.p)));
 assert.ok(result.arrivals.every(r=>!r.estimated));
 assert.ok(!calls.some(path=>path.endsWith('/Previsao/Linha')));
});

test('line fallback is authoritative even when its official IDs are entirely different from raw GPS estimates',async()=>{
 const actual=[{...v,p:54321,t:'17:17'},{...v,p:54322,t:'17:17'}];
 const live=makeLive({async request(o){
  if(o.method==='POST')return {status:200,data:true};
  if(o.url.endsWith('/Posicao'))return {status:200,data:{hr:'17:12',l:[group]}};
  if(o.url.includes('/Previsao/Linha?'))return {status:200,data:{hr:'17:12',ps:[{cp:123,py:-23.5,px:-46.59,vs:actual}]}};
  return {status:200,data:{hr:'17:12',p:null}};
 }},async()=> 'fake',async()=>c,()=>now,{sleep:async()=>{}});
 const result=await live.api('/stops/123/arrivals',{recover:true});
 assert.deepEqual(result.arrivals.map(r=>[r.prefix,r.time,r.estimated]),[['54321','17:17',undefined],['54322','17:17',undefined]]);
});

test('invalid or contradictory physical identifiers cannot produce phantom GPS estimates',()=>{
 const duplicate={...v,p:'00012345'},other={...v,p:12346};
 const bad=[null,0,'unknown','undefined','abc',{},[12345],true,1.5,-1].map(p=>({...v,p}));
 const rows=gpsArrivals(c,id,[{...group,vs:[v,duplicate,other,...bad]},{...group,c:'675A-10',lt0:'METRO SAO JUDAS',vs:[duplicate]}],new Map(),now);
 assert.deepEqual(rows.map(r=>r.prefix),['12346']);
 const conflict={...v,p:'0012345',px:-46.61};
 assert.deepEqual(gpsArrivals(c,id,[{...group,vs:[v,conflict,other]}],new Map(),now).map(r=>r.prefix),['12346']);
});
