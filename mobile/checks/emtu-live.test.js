import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEmtu,makeEmtuPrimary,EMTU_POLL_MS} from '../src/emtu-live.js';
import {makeRegionalLive} from '../src/artesp-live.js';
const t=Date.parse('2026-12-03T14:48:16Z');
const vehicle={codigoLinha:'380',prefixo:'12345',sentidoLinha:'circular',latitude:-23.68,longitude:-46.62,dataUltimaTransmissao:t-10000,idRota:385};
const sample={linhas:[{codigo:'380',rotas:[{id:385}],veiculos:[vehicle]}]};
const catalog={lines:{'artesp:380':{source:'ARTESP',code:'380'}},trips:{},shapes:{}};
test('normaliza GPS e preserva data de transmissão, sem seqPonto',()=>{
 const r=normalizeEmtu(sample,'380',t);
 assert.equal(r.provider,'EMTU_NOXXONSAT');assert.equal(r.linhas[0].onibus[0].idade_s,10);
 assert.equal(normalizeEmtu(sample,'390',t),null);
 assert.equal(normalizeEmtu(sample,'380',t+300000),null);
 assert.equal(normalizeEmtu({linhas:[{...sample.linhas[0],veiculos:[{...vehicle,idRota:999}]}]},'380',t),null);
});
test('cache de 30 segundos e bloqueio de 403 sem credenciais',async()=>{
 let calls=0,time=t;
 const f=makeEmtuPrimary({request:async o=>{calls++;assert.equal(new URL(o.url).searchParams.get('linha'),'380');return {status:calls===1?200:403,data:sample};}},()=>time);
 const rows=await Promise.all([f('380'),f('380')]);assert.ok(rows[0]);assert.ok(rows[1]);assert.equal(calls,1);
 time+=EMTU_POLL_MS+1;assert.equal(await f('380'),null);assert.equal(await f('390'),null);assert.equal(calls,2);
});
test('integração automática: EMTU primeiro e CCM em contingência',async()=>{
 let calls=[];
 const ccm={atualizado_em:new Date(t).toISOString(),linhas:[{codigo:'380',disponivel:true,onibus:[]}]};
 const make=status=>makeRegionalLive({request:async o=>{calls.push(o.url);return o.url.includes('noxxonsat')?{status,data:sample}:{status:200,data:ccm};}},async()=> 'https://example.org/positions',async()=>catalog,()=>t,{emtuPrimary:true});
 const a=await make(200).api({lineId:'artesp:380'});assert.equal(a.vehicles[0].provider,'EMTU_NOXXONSAT');assert.equal(a.vehicles[0].capturedAt,new Date(t-10000).toISOString());assert.equal(calls.length,1);
 calls=[];const b=await make(403).api({lineId:'artesp:380'});assert.equal(b.status,'ONLINE');assert.equal(calls.length,2);
});

test('contract from 03 Dec HAR: GPS timestamps are epoch milliseconds and route IDs are numeric',()=>{
 // Minimal capture-shaped fixture; prefix anonymized and non-GPS fields omitted.
 const now=Date.parse('2026-12-03T14:48:16.530Z');
 const root={linhas:[{codigo:'380',id:2638,rotas:[{id:385,idLinha:2638}],veiculos:[{prefixo:'fixture-1',codigoLinha:'380',sentidoLinha:'circular',idRota:385,dataUltimaTransmissao:1796309269000,latitude:-23.683919,longitude:-46.626886,seqPonto:0,alertaNaoTransmitiuCiclo:false,dentroRota:true}]}]};
 const result=normalizeEmtu(root,'380',now);
 assert.equal(result.provider,'EMTU_NOXXONSAT');
 assert.equal(result.linhas[0].onibus[0].idade_s,27.53);
 assert.equal(result.linhas[0].onibus[0].sentido,'circular');
});
