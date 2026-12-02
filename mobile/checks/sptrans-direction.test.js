import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLive,stopHeadsigns,stopDestination,upcomingPrediction} from '../src/live.js';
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
 const clockText=ms=>new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms);
 return {status:200,data:{hr:clockText(clock),p:{cp:Number(id),py:-23.5,px:-46.6,l:[{...swapped,vs:[{...swapped.vs[0],t:clockText(clock+600000),ta:new Date(clock).toISOString()}]}]}}};
 }},async()=> 'test',async()=>c,()=>clock);
 let result=await live.api('/stops/'+id+'/arrivals');assert.equal(result.arrivals[0].destination,'Rio Pequeno');assert.equal(result.arrivals[0].direction,1);
 clock+=31000;await live.api('/stops/'+id+'/arrivals');assert.equal(verifies,1);
 member=false;clock+=21600001;result=await live.api('/stops/'+id+'/arrivals');assert.equal(result.arrivals.length,0);
});

test('failed secondary direction lookup retains official stop ETA and original GPS timestamp',async()=>{
 const live=makeLive({async request(o){
  if(o.url.includes('/Login/'))return {status:200,data:true};
  if(o.url.includes('/BuscarParadasPorLinha'))return {status:503};
  return {status:200,data:{hr:'15:00',p:{cp:Number(id),py:-23.5,px:-46.6,l:[swapped]}}};
 }},async()=> 'test',async()=>c,()=>now);
 const result=await live.api('/stops/'+id+'/arrivals');assert.equal(result.status,'ONLINE');assert.equal(result.arrivals.length,1);assert.equal(result.arrivals[0].directionUnverified,true);assert.equal(result.arrivals[0].time,'15:10');assert.equal(result.arrivals[0].capturedAt,swapped.vs[0].ta);
});

test('only future or current official stop arrivals, including midnight rollover',()=>{
 assert.equal(upcomingPrediction('15:00','15:10',now),true);
 assert.equal(upcomingPrediction('15:00','14:59',now),false);
 assert.equal(upcomingPrediction('15:00','15:01',now+120000),false);
 assert.equal(upcomingPrediction('15:00','15:10',now+240000),false);
 assert.equal(upcomingPrediction('23:59','00:03',Date.parse('2026-12-02T02:59:00Z')),true);
});

test('missing stop arrivals are recovered by directional official code, not opposite direction',async()=>{
 const forward={...swapped,cl:321,sl:2,lt0:'RIO PEQUENO',lt1:'IPIRANGA'},wrong={...swapped,cl:123};
 const seen=[];
 const live=makeLive({async request(o){seen.push(o.url);if(o.url.includes('/Login/'))return {status:200,data:true};
 if(o.url.endsWith('/Posicao'))return {status:200,data:{hr:'15:00',l:[forward,wrong]}};
 if(o.url.includes('/BuscarParadasPorLinha'))return {status:200,data:[{cp:Number(o.url.endsWith('321')?id:other)}]};
 if(o.url.includes('/Previsao?'))return {status:200,data:{hr:'15:00',p:{cp:Number(id),l:[forward]}}};
 return {status:200,data:{hr:'15:00',p:{cp:Number(id),py:-23.5,px:-46.6,l:[]}}};
 }},async()=> 'test',async()=>c,()=>now);
 const result=await live.api('/stops/'+id+'/arrivals');assert.equal(result.arrivals.length,1);assert.equal(result.arrivals[0].lineId,321);assert.equal(result.arrivals[0].destination,'Rio Pequeno');assert.ok(seen.some(u=>u.includes('/Previsao?')&&u.endsWith('321')));assert.ok(!seen.some(u=>u.includes('/Previsao?')&&u.endsWith('123')));
});
