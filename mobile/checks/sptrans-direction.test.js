import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLive,stopHeadsigns,stopDestination} from '../src/live.js';
const id='1234567',other='7654321',line='477P-10',now=Date.parse('2026-12-01T18:00:00Z');
const c={lines:{[line]:{code:line}},stops:{[id]:{lat:-23.5,lon:-46.6},[other]:{lat:-23.501,lon:-46.601}},trips:{A:[line,'Rio Pequeno','0'],B:[line,'Ipiranga','1']},byStop:{[id]:[['A',0]],[other]:[['B',0]]}};
const swapped={c:line,cl:123,sl:1,lt0:'IPIRANGA',lt1:'RIO PEQUENO',vs:[{p:987,t:'15:10',ta:new Date(now).toISOString()}]};
test('destination at a saved stop is verified, not blindly flipped by numeric direction',()=>{
 const names=stopHeadsigns(c,id).get(line);
 assert.equal(stopDestination(names,swapped),null);
 assert.equal(stopDestination(names,swapped,true),'Rio Pequeno');
 assert.equal(stopDestination(names,{...swapped,lt0:'RIO PEQUENO',lt1:'IPIRANGA'}),'Rio Pequeno');
 assert.equal(stopDestination(stopHeadsigns(c,other).get(line),swapped),'Ipiranga');
});
test('favorite arrival checks exact direction-specific stop ID before correcting swapped label',async()=>{
 let verifies=0,clock=now,member=true;
 const live=makeLive({async request(o){
 if(o.url.includes('/Login/'))return {status:200,data:true};
 if(o.url.includes('/BuscarParadasPorLinha')){verifies++;assert.match(o.url,/codigoLinha=123$/);return {status:200,data:member?[{cp:Number(id)}]:[{cp:Number(other)}]};}
 return {status:200,data:{hr:'15:00',p:{cp:Number(id),py:-23.5,px:-46.6,l:[swapped]}}};
 }},async()=> 'test',async()=>c,()=>clock);
 let result=await live.api('/stops/'+id+'/arrivals');assert.equal(result.arrivals[0].destination,'Rio Pequeno');assert.equal(result.arrivals[0].direction,1);
 clock+=31000;await live.api('/stops/'+id+'/arrivals');assert.equal(verifies,1);
 member=false;clock+=21600001;result=await live.api('/stops/'+id+'/arrivals');assert.equal(result.arrivals.length,0);
});
