import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLive} from '../src/live.js';
const now=Date.parse('2026-12-21T14:33:00Z'),stamp=age=>new Date(now-age).toISOString();
const bus=(p,age=10000,extra={})=>({p,ta:stamp(age),py:-23.502,px:-46.605,...extra});
const g=(c='5106-21',vs=[])=>({c,cl:12,sl:1,lt0:'E.T. ÁGUA ESPRAIADA',vs});
const directory=[{lt:'5106',tl:21,sl:1,cl:12,tp:'E.T. ÁGUA ESPRAIADA',ts:'Origem'},{lt:'5106',tl:10,sl:1,cl:99,tp:'Other'}];
const ok=data=>({status:200,data}),bad=()=>({status:503});
const stop=(l,extra={})=>ok({p:{cp:123,py:-23.5,px:-46.6,l,...extra}});
function setup(fn,{deny=false}={}){
 const calls=[];
 const http={async request(o){const u=new URL(o.url),path=u.pathname.replace('/v2.1','');calls.push(path+u.search);if(o.method==='POST')return deny?{status:403,data:{error_code:1010}}:ok(true);return fn(path,u.searchParams);}};
 const catalog={stops:{123:{lat:-23.5,lon:-46.6}}};
 return {calls,client:makeLive(http,async()=> 'test-only',async()=>catalog,()=>now,{sleep:async()=>{},random:()=>0})};
}
test('cold radar uses exact official directional code when city fleet fails',async()=>{
 const {client,calls}=setup((p,q)=>p==='/Linha/Buscar'?ok(directory):p==='/Posicao/Linha'&&q.get('codigoLinha')==='12'?ok({vs:[bus(100)]}):bad());
 const r=await client.api('/vehicles',{line:'5106-21'});assert.equal(r.status,'ONLINE');assert.equal(r.gpsSource,'LINE_POSITION');assert.equal(r.vehicles[0].prefix,'100');assert.ok(!calls.some(x=>x.includes('codigoLinha=99')));
});
test('line prediction uses newest actual GPS, never stale, future or schedule-only coordinates',async()=>{
 const {client}=setup(p=>p==='/Linha/Buscar'?ok(directory):p==='/Posicao/Linha'?ok({vs:[]}):p==='/Previsao/Linha'?ok({ps:[{vs:[bus(100,40000),bus(200,151000),bus(300,-20000),{p:400,t:'11:40'},bus(500,1000,{py:null})]},{vs:[bus(100,1000,{py:-23.51})]}]}):bad());
 const r=await client.api('/vehicles',{line:'5106-21'});assert.equal(r.gpsSource,'LINE_PREDICTION');assert.deepEqual(r.vehicles.map(v=>[v.prefix,v.lat]),[['100',-23.51]]);
});
test('stop prediction recovers real vehicle even when whole city feed fails',async()=>{
 const {client,calls}=setup(p=>p==='/Previsao/Parada'?stop([g('5106-21',[bus(100),bus(200,200000),{p:300,t:'11:40'}]),g('5106-10',[bus(400)])]):bad());
 const r=await client.stopFleet(['123'],['5106-21']);
 assert.equal(r.status,'ONLINE');assert.equal(r.vehicles.length,1);assert.equal(r.vehicles[0].gpsSource,'STOP_PREDICTION');assert.equal(r.vehicles[0].lat,-23.502);assert.ok(!calls.some(x=>x.startsWith('/Linha/Buscar')));
});
test('stop GPS supplements rather than replaces available city fleet',async()=>{
 const {client}=setup(p=>p==='/Posicao'?ok({l:[g('627J-10',[bus(200)])]}):p==='/Previsao/Parada'?stop([g('5106-21',[bus(100)])]):bad());
 const r=await client.stopFleet(['123'],['627J-10','5106-21']);assert.equal(r.status,'ONLINE');assert.deepEqual(r.vehicles.map(v=>v.prefix).sort(),['100','200']);
});
test('stop coordinates and identity must match catalog',async()=>{
 const {client}=setup(p=>p==='/Previsao/Parada'?stop([g('5106-21',[bus(100)])],{py:-23.6}):bad());
 const r=await client.stopFleet(['123'],['5106-21']);assert.equal(r.status,'UNAVAILABLE');assert.equal(r.vehicles.length,0);
});
test('verified empty prediction differs from total GPS failure',async()=>{
 const a=setup(p=>p==='/Previsao/Parada'?stop([]):bad()),b=setup(()=>bad());
 assert.equal((await a.client.stopFleet(['123'],['5106-21'])).status,'ONLINE');
 assert.equal((await b.client.stopFleet(['123'],['5106-21'])).status,'UNAVAILABLE');
});
test('Cloudflare denial stops redundant access attempts until cooldown',async()=>{
 const {client,calls}=setup(()=>bad(),{deny:true});
 const r=await client.stopFleet(['123'],['5106-21']);assert.equal(r.status,'UNAVAILABLE');assert.equal(r.reason,'ACCESS_BLOCKED');
 assert.equal((await client.api('/vehicles',{line:'5106-21'})).reason,'ACCESS_BLOCKED');
 assert.equal((await client.api('/status')).reason,'ACCESS_BLOCKED');assert.equal(calls.length,1);assert.match(calls[0],/Login\/Autenticar/);
});
test('stop radar tries bounded official line fallback even if city reports empty',async()=>{
 const {client,calls}=setup(p=>p==='/Posicao'?ok({l:[]}):p==='/Linha/Buscar'?ok(directory):p==='/Posicao/Linha'?ok({vs:[bus(100)]}):bad());
 const r=await client.stopFleet(['123'],['5106-21','627J-10','675A-10','1234-10']);assert.equal(r.status,'ONLINE');assert.equal(r.vehicles[0].prefix,'100');assert.equal(calls.filter(x=>x.startsWith('/Linha/Buscar')).length,3);
});
