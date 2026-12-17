import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRegionalPositions,makeRegionalLive,regionalHeaders} from '../src/artesp-live.js';
const now=Date.parse('2026-12-01T03:04:17.001Z');
const root={atualizado_em:'2026-12-01T00:04:17.001735-03:00',linhas:[{codigo:'134',disponivel:true,onibus:[]},{codigo:'390',disponivel:true,onibus:[{prefixo:'21323',sentido:'ida',lat:-23.551066,lng:-46.814455,idade_s:187},{prefixo:'21325',sentido:'volta',lat:-23.488291,lng:-46.869361,idade_s:107}]}]};
test('normaliza a captura CCM sem confundir horário HTTP e GPS',()=>{
 const a=normalizeRegionalPositions(root,'390',{},now);
 assert.equal(a.status,'ONLINE');assert.equal(a.vehicles.length,2);
 assert.equal(a.vehicles[0].capturedAt,'2026-12-01T03:01:10.001Z');
 assert.equal(a.vehicles[1].lon,-46.869361);
 assert.equal(normalizeRegionalPositions(root,'134',{},now).vehicles.length,0);
 assert.equal(normalizeRegionalPositions(root,'999',{},now).status,'UNAVAILABLE');
 assert.equal(normalizeRegionalPositions(root,'390',{},now+300000).vehicles.length,0);
 assert.equal(normalizeRegionalPositions(root,'390',{prefix:'21325'},now).vehicles.length,1);
});
test('integração desabilitada por padrão, cache e seleção por ID regional',async()=>{
 let endpoint='',calls=0;
 const live=makeRegionalLive({async request(o){calls++;assert.equal(new URL(o.url).searchParams.get('linhas'),'390');return {status:200,data:root};}},async()=>endpoint,async()=>({lines:{'artesp:x':{source:'ARTESP',code:'390'}}}),()=>now);
 assert.equal((await live.api({lineId:'artesp:x'})).status,'SCHEDULE_ONLY');assert.equal(calls,0);
 endpoint='https://example.org/positions';
 const rs=await Promise.all([live.api({lineId:'artesp:x'}),live.api({lineId:'artesp:x'})]);
 assert.equal(calls,1);assert.equal(rs[0].vehicles.length,2);assert.equal(rs[1].vehicles.length,2);
 assert.equal((await live.api({lineId:'390'})).status,'SCHEDULE_ONLY');
});

test('resposta pública confirmada em 01/12 às 00:25, linha 390',()=>{
 const sample={atualizado_em:'2026-12-01T00:25:25.922443-03:00',linhas:[{codigo:'390',situacao:'normal',disponivel:true,onibus:[{prefixo:'21325',sentido:'volta',lat:-23.520313,lng:-46.833694,idade_s:52}]}]};
 const a=normalizeRegionalPositions(sample,'390',{},Date.parse(sample.atualizado_em));
 assert.equal(a.status,'ONLINE');assert.equal(a.vehicles.length,1);
 assert.equal(a.vehicles[0].capturedAt,'2026-12-01T03:24:33.922Z');
 assert.equal(a.vehicles[0].lat,-23.520313);assert.equal(a.vehicles[0].lon,-46.833694);
});

test('distingue erro HTTP de linha indisponível, formato e relógio',async()=>{
 const make=(request)=>makeRegionalLive({request},async()=> 'https://example.org/positions',async()=>({lines:{'artesp:x':{source:'ARTESP',code:'390'}}}),()=>now);
 const p={lineId:'artesp:x'};
 assert.equal((await make(async()=>({status:403})).api(p)).reason,'HTTP_403');
 assert.equal((await make(async()=>{throw Error('timeout');}).api(p)).reason,'NETWORK');
 assert.equal((await make(async()=>({status:200,data:'<html>'})).api(p)).reason,'INVALID_FORMAT');
 assert.equal(normalizeRegionalPositions({...root,linhas:[]},'390',{},now).reason,'LINE_NOT_FOUND');
 assert.equal(normalizeRegionalPositions(root,'390',{},now-20000).reason,'CLOCK_SKEW');
});

test('linha circular 279: preserva GPS e sentido da captura real do CCM',()=>{
 const sample={atualizado_em:'2026-12-01T00:45:35.559156-03:00',linhas:[{codigo:'279',situacao:'normal',disponivel:true,onibus:[{prefixo:'80005',sentido:'circular',lat:-23.620936,lng:-46.627686,idade_s:15}]}]};
 const stamp=Date.parse(sample.atualizado_em),r=normalizeRegionalPositions(sample,'279',{},stamp);
 assert.equal(r.status,'ONLINE');assert.equal(r.vehicles.length,1);
 assert.deepEqual(r.vehicles[0],{source:'ARTESP',prefix:'80005',line:'279',direction:'circular',destination:'Circular',lat:-23.620936,lon:-46.627686,capturedAt:'2026-12-01T03:45:20.559Z'});
 assert.equal(normalizeRegionalPositions(sample,'279',{},stamp+300000).vehicles.length,0);
});

test('403 interrompe novas consultas automáticas ao mesmo endpoint durante a sessão',async()=>{
 let calls=0,time=now;
 const live=makeRegionalLive({async request(){calls++;return {status:403};}},async()=> 'https://example.org/positions',async()=>({lines:{'artesp:x':{source:'ARTESP',code:'390'},'artesp:y':{source:'ARTESP',code:'279'}}}),()=>time);
 assert.equal((await live.api({lineId:'artesp:x'})).reason,'HTTP_403');
 time+=600000;
 assert.equal((await live.api({lineId:'artesp:y'})).reason,'HTTP_403');
 assert.equal(calls,1);
});

test('CCM indisponível pode devolver última posição circular válida; retomada volta a ONLINE',async()=>{
 let clock=Date.parse('2026-12-01T01:02:29.897144-03:00');
 let sample={atualizado_em:'2026-12-01T01:02:29.897144-03:00',linhas:[{codigo:'279',situacao:'normal',disponivel:false,onibus:[{prefixo:'80005',sentido:'circular',lat:-23.622991,lng:-46.6351609,idade_s:248}]}]};
 const live=makeRegionalLive({async request(){return {status:200,data:sample};}},async()=> 'https://example.org/positions',async()=>({lines:{'artesp:279':{source:'ARTESP',code:'279'}}}),()=>clock);
 const p={lineId:'artesp:279'},r=await live.api(p);
 assert.equal(r.status,'DEGRADED');assert.equal(r.vehicles.length,1);assert.equal(r.vehicles[0].lastKnown,true);
 assert.equal(normalizeRegionalPositions(sample,'279',{},clock+900000).vehicles.length,0);
 sample={atualizado_em:'2026-12-01T01:03:12.809932-03:00',linhas:[{codigo:'279',situacao:'normal',disponivel:true,onibus:[{prefixo:'80005',sentido:'circular',lat:-23.625955,lng:-46.62933,idade_s:139}]}]};
 clock=Date.parse(sample.atualizado_em);const resumed=await live.api(p);
 assert.equal(resumed.status,'ONLINE');assert.equal(resumed.vehicles[0].lastKnown,undefined);
});

test('cliente ARTESP utiliza identidade real do WebView e identifica o aplicativo',async()=>{
 const ua='Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36';
 const headers=regionalHeaders(ua);
 assert.equal(headers.Accept,'application/json');
 assert.equal(headers['User-Agent'],ua+' BusqueSeuOnibus/1.0 (+https://busqueseuonibus.com)');
 assert.equal(headers.Referer,undefined);
 assert.equal(regionalHeaders('bad\r\nheader')['User-Agent'],'BusqueSeuOnibus/1.0 (+https://busqueseuonibus.com)');
 const live=makeRegionalLive({async request(o){assert.deepEqual(o.headers,headers);return {status:200,data:root};}},async()=> 'https://example.org/positions',async()=>({lines:{'artesp:x':{source:'ARTESP',code:'390'}}}),()=>now,{userAgent:ua});
 assert.equal((await live.api({lineId:'artesp:x'})).status,'ONLINE');
});

test('ARTESP cache refreshes after 5 seconds, not earlier',async()=>{
 let clock=now,calls=0;const live=makeRegionalLive({async request(){calls++;return {status:200,data:root};}},async()=> 'https://ccm.artesp.sp.gov.br/onibus/ao-vivo/posicoes/',async()=>({lines:{'artesp:x':{source:'ARTESP',code:'390'}}}),()=>clock);
 const p={lineId:'artesp:x'};await live.api(p);clock+=4999;await live.api(p);assert.equal(calls,1);clock+=1;await Promise.all([live.api(p),live.api(p),live.api(p)]);assert.equal(calls,2);
});

test('regional stop preserves timetable separately without claiming live GPS, and queries all its lines when opened',async()=>{
 const clock=Date.parse('2026-12-01T13:21:00Z'),id='artesp:94374',a='artesp:280',b='artesp:280BI1';let calls=[];
 const c={stops:{[id]:{lat:-23.5,lon:-46.6}},lines:{[a]:{id:a,code:'280',source:'ARTESP'},[b]:{id:b,code:'280BI1',source:'ARTESP'}},byStop:{[id]:[['A',60],['B',0]]},trips:{A:[a,'Osasco','0','SA','daily'],B:[b,'Cidade Universitária','1','SB','daily']},services:{daily:['20260101','20261231',1,1,1,1,1,1,1]},scheduledDepartures:{A:[37800],B:[49920]},frequencies:{},shapes:{}};
 const live=makeRegionalLive({async request(o){const code=new URL(o.url).searchParams.get('linhas');calls.push(code);return {status:200,data:{atualizado_em:new Date(clock).toISOString(),linhas:[{codigo:code,disponivel:true,onibus:[]}]}};}},async()=> 'https://example.org/positions',async()=>c,()=>clock);
 const nearby=await live.arrivals(id);assert.equal(calls.length,0);assert.equal(nearby.arrivals.length,2);assert.ok(nearby.arrivals.every(v=>v.scheduled&&!v.estimated));assert.equal(Date.parse(nearby.arrivals[0].etaAt)-clock,600000);
 const selected=await live.arrivals(id,undefined,{allLines:true});assert.deepEqual(calls.sort(),['280','280BI1']);assert.equal(selected.status,'SCHEDULE_ONLY');assert.equal(selected.arrivals.length,2);
});

test('ARTESP retains valid ETA during a short interruption without refreshing GPS timestamp',async()=>{
 const t=Date.parse('2026-12-01T17:46:00Z'),id='artesp:21461',line='artesp:280';let clock=t,lon=-46.601,online=true;
 const c={stops:{[id]:{lat:-23.5,lon:-46.59}},lines:{[line]:{id:line,code:'280',source:'ARTESP'}},byStop:{[id]:[['A',0]]},trips:{A:[line,'São Bernardo','0','S','daily']},services:{daily:['20260101','20261231',1,1,1,1,1,1,1]},scheduledDepartures:{A:[15*3600+10*60]},frequencies:{},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]]}};
 const live=makeRegionalLive({async request(){return {status:200,data:{atualizado_em:new Date(clock).toISOString(),linhas:[{codigo:'280',disponivel:online,onibus:[{prefixo:'1',sentido:'ida',lat:-23.5,lng:lon,idade_s:0}]}]}};}},async()=> 'https://example.org/positions',async()=>c,()=>clock);
 const first=await live.arrivals(id,line);assert.equal(first.arrivals[0].estimateMethod,'GPS_AVERAGE');assert.equal(first.vehicles[0].prefix,'1');
 clock+=30000;lon=-46.60;const moving=(await live.arrivals(id,line)).arrivals[0];assert.equal(moving.estimated,true);assert.equal(moving.held,undefined);
 clock+=10000;const paused=(await live.arrivals(id,line)).arrivals[0];assert.equal(paused.estimated,true);assert.notEqual(paused.held,true);assert.notEqual(paused.capturedAt,moving.capturedAt);
 online=false;clock+=30000;const lost=await live.arrivals(id,line);
 // A newer degraded transmission with no verified approach must not retain old ETA.
 assert.equal(lost.arrivals[0].scheduled,true);assert.equal(lost.vehicles.length,0);
 online=true;clock+=30000;lon=-46.598;const resumed=(await live.arrivals(id,line)).arrivals[0];assert.equal(resumed.estimated,true);assert.equal(resumed.held,undefined);
 online=false;clock+=121000;const expired=await live.arrivals(id,line);assert.equal(expired.arrivals[0].scheduled,true);
});

test('live ETA for outbound does not hide scheduled return destination',async()=>{
 const t=Date.parse('2026-12-01T17:46:00Z'),id='artesp:1',line='artesp:280';let clock=t,lon=-46.601;
 const c={stops:{[id]:{lat:-23.5,lon:-46.59}},lines:{[line]:{id:line,code:'280',source:'ARTESP'}},byStop:{[id]:[['A',0],['B',0]]},trips:{A:[line,'São Bernardo','0','S','daily'],B:[line,'Osasco','1','R','daily']},services:{daily:['20260101','20261231',1,1,1,1,1,1,1]},scheduledDepartures:{A:[15*3600+10*60],B:[15*3600+20*60]},frequencies:{},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]],R:[[-23.5,-46.58],[-23.5,-46.59],[-23.5,-46.61]]}};
 const live=makeRegionalLive({async request(){return {status:200,data:{atualizado_em:new Date(clock).toISOString(),linhas:[{codigo:'280',disponivel:true,onibus:[{prefixo:'1',sentido:'ida',lat:-23.5,lng:lon,idade_s:0}]}]}};}},async()=> 'https://example.org/positions',async()=>c,()=>clock);
 assert.equal((await live.api({lineId:line})).vehicles[0].destination,'São Bernardo');
 clock+=30000;lon=-46.60;const rows=(await live.arrivals(id,line)).arrivals;
 assert.equal(rows.length,2);assert.ok(rows.some(r=>r.estimated&&r.destination==='São Bernardo'));assert.ok(rows.some(r=>r.scheduled&&r.destination==='Osasco'));
});

test('EMTU stop radar and list share passing order; no stale ETA after the bus crosses the stop',async()=>{
 const t=Date.parse('2026-12-17T22:31:00Z'),stop='artesp:belini',line='artesp:263';let clock=t,passed=false,calls=0,available=true;
 const c={stops:{[stop]:{lat:-23.5,lon:-46.59}},lines:{[line]:{id:line,code:'263',source:'ARTESP'}},byStop:{[stop]:[['A',0]]},trips:{A:[line,'Vila Yara','0','S','daily'],B:[line,'Outro sentido','1','R','daily']},services:{daily:['20260101','20261231',1,1,1,1,1,1,1]},scheduledDepartures:{A:[20*3600]},frequencies:{},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]],R:[[-23.5,-46.58],[-23.5,-46.59],[-23.5,-46.61]]}};
 const gps=(prefix,direction,lon)=>({codigoLinha:'263',prefixo:prefix,sentidoLinha:direction,latitude:-23.5,longitude:lon,dataUltimaTransmissao:clock,idRota:direction==='ida'?1:2});
 const live=makeRegionalLive({async request(o){calls++;if(!available)throw Error('timeout');assert.match(o.url,/noxxonsat/);return {status:200,data:{linhas:[{codigo:'263',rotas:[{id:1},{id:2}],veiculos:[gps('A','ida',passed?-46.5898:-46.5905),gps('B','ida',-46.588),gps('C','volta',-46.588),gps('D','ida',-46.60)]}]}};}},async()=> 'https://example.org/positions',async()=>c,()=>clock,{emtuPrimary:true});
 const [a,b]=await Promise.all([live.arrivals(stop,undefined,{allLines:true}),live.arrivals(stop,undefined,{allLines:true})]);
 assert.equal(calls,1);assert.deepEqual(a,b);assert.deepEqual(a.arrivals.map(r=>r.prefix).sort(),['A','D']);assert.deepEqual(a.vehicles.map(v=>v.prefix).sort(),['A','D']);
 clock+=31000;passed=true;const next=await live.arrivals(stop,undefined,{allLines:true});
 assert.deepEqual(next.arrivals.map(r=>r.prefix),['D']);assert.deepEqual(next.vehicles.map(v=>v.prefix),['D']);assert.equal(next.arrivals[0].estimateMethod,'GPS_STOPPED');
 clock+=31000;available=false;const outage=await live.arrivals(stop,undefined,{allLines:true});
 assert.equal(outage.arrivals[0].prefix,'D');assert.equal(outage.arrivals[0].held,true);assert.equal(outage.vehicles.length,0);assert.equal(outage.status,'DEGRADED');
 clock+=91000;const expired=await live.arrivals(stop,undefined,{allLines:true});
 assert.equal(expired.arrivals[0].scheduled,true);assert.equal(expired.vehicles.length,0);
});

test('a slow regional line does not block arrivals from another line at the same point',async()=>{
 const clock=Date.parse('2026-12-17T22:31:00Z'),stop='artesp:belini',a='artesp:263',b='artesp:086';
 const c={stops:{[stop]:{lat:-23.5,lon:-46.59}},lines:{[a]:{id:a,code:'263',source:'ARTESP'},[b]:{id:b,code:'086',source:'ARTESP'}},byStop:{[stop]:[['A',0],['B',0]]},trips:{A:[a,'Vila Yara','0','S','daily'],B:[b,'Lapa','0','S','daily']},services:{daily:['20260101','20261231',1,1,1,1,1,1,1]},scheduledDepartures:{A:[20*3600],B:[20*3600]},frequencies:{},shapes:{S:[[-23.5,-46.61],[-23.5,-46.59],[-23.5,-46.58]]}};
 let release;const slow=new Promise(resolve=>{release=resolve;});
 const make=code=>({status:200,data:{atualizado_em:new Date(clock).toISOString(),linhas:[{codigo:code,disponivel:true,onibus:[{prefixo:code,sentido:'ida',lat:-23.5,lng:-46.6,idade_s:0}]}]}});
 const live=makeRegionalLive({async request(o){const code=new URL(o.url).searchParams.get('linhas');return code==='086'?slow:make(code);}},async()=> 'https://example.org/positions',async()=>c,()=>clock);
 try{
  const partial=await live.arrivals(stop,undefined,{allLines:true});
  assert.equal(partial.updating,true);assert.equal(partial.arrivals.find(r=>r.code==='263').estimated,true);assert.equal(partial.arrivals.find(r=>r.code==='086').scheduled,true);
 }finally{release(make('086'));}
 await new Promise(resolve=>setImmediate(resolve));
 const full=await live.arrivals(stop,undefined,{allLines:true});
 assert.equal(full.updating,undefined);assert.ok(full.arrivals.every(r=>r.estimated));assert.equal(full.vehicles.length,2);
});
