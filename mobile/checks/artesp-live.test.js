import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRegionalPositions,makeRegionalLive} from '../src/artesp-live.js';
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
