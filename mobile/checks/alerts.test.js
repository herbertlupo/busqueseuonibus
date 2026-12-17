import test from 'node:test';
import assert from 'node:assert/strict';
import {spIndex,spNotice,noticeWindows,parseCge,parseCet,parseArtesp,officialHits,nearAlerts,cacheSource,createGpsMonitor,roadMentionHits} from '../src/alerts.js';
const now=Date.parse('2026-12-17T10:00:00-03:00');
const entry={url:'https://www.sptrans.com.br/informativos/sudeste/teste/12/',title:'Desvio da linha 475M-10',start:Date.parse('2026-12-19T00:00:00-03:00')};
const doc=(p)=>'<div class="col-md-9">'+p+'</div><div class="col-md-3 sidebar-alteracoesOP">';
test('SPTrans index selects dated official links, excludes historical and unrelated links',()=>{
 const page='<ul class="alteracoesOP"><a href="/informativos/sudeste/teste/12/"><small>Entrará em vigor em 19 de dezembro de 2026</small><div>Desvio da linha 475M-10</div></a><a href="/informativos/sudeste/antigo/11/"><small>Entrou em vigor em 1 de dezembro de 2026</small>Antigo</a></ul>';
 assert.deepEqual(spIndex(page,now),[entry]);
 assert.throws(()=>spIndex('<h1>Challenge</h1>',now));
});
test('future SPTrans report matches exact line and source, then expires',()=>{
 const html=doc('<p>Sábado, <strong>19/12/2026</strong>, das 16h às 21h.</p><p>Motivo: evento cultural.</p><p>Ida: sem alteração.<br>Volta: desvio.</p>');
 const rows=spNotice(html,entry,now);
 assert.equal(rows[0].status,'Programado');assert.match(rows[0].description,/Volta: desvio/);
 assert.equal(officialHits([{code:'475M-10',source:'SPTrans'}],rows,now).length,1);
 assert.equal(officialHits([{code:'475M-10',source:'ARTESP'},{code:'475M-11'}],rows,now).length,0);
 assert.deepEqual(spNotice(html,entry,Date.parse('2026-12-19T22:00:00-03:00')),[]);
});
test('multiple dates with overnight windows are separate; unknown schedules not reported as active',()=>{
 const w=noticeWindows('Sexta-feira e sábado, 18 e 19/12/2026, das 23h às 4h do dia seguinte.');
 assert.equal(w.length,2);assert.equal(w[0].end-w[0].start,5*3600000);
 const r=spNotice(doc('<p>Alteração a partir de 16/12/2026.</p><p>Motivo: obras.</p>'),{...entry,start:now-86400000},now);
 assert.match(r[0].status,/confirme vigência/);
});
test('CGE uses only active incidents in the current dated page; rejects other days and malformed pages',()=>{
 const block=(flag)=>'<div class="ponto-de-alagamento"><li class="'+flag+'-intransitavel"> </li><li class="arial-descr-alag col-local">De 09:15 a <br/>AV TESTE</li><li class="arial-descr-alag">Sentido: AMBOS<br/>Referência: 400</li></div>';
 const html='<input name="dataBusca" value="17/12/2026">'+block('ativo')+block('inativo');
 const rows=parseCge(html,now);assert.equal(rows.length,1);assert.match(rows[0].label,/intransitável/);
 assert.throws(()=>parseCge(html,now+86400000));
 assert.deepEqual(parseCge('<input name="dataBusca" value="17/12/2026"><h2>Não há registros de alagamentos para essa data.</h2>',now),[]);
});
test('ARTESP only active records; rejects challenge and cross-agency matches',()=>{
 const row=(id,status)=>'<tr>'+[id,'17/12/2026 09:00 em aberto',status,'CANCELAMENTO DE PARTIDAS','SAO PAULO','EMPRESA','032','0','Terminal','Detalhes'].map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const rows=parseArtesp('<h1>Ocorrências Operacionais</h1><table><th>Concessão / Empresa</th>'+row('12/2026','Ativa')+row('13/2026','Encerrada')+'</table>');
 assert.equal(rows.length,1);assert.equal(officialHits([{code:'032',source:'ARTESP'}],rows,now).length,1);assert.equal(officialHits([{code:'032',source:'SPTrans'}],rows,now).length,0);
 assert.throws(()=>parseArtesp('<title>Verificando o navegador</title>'));
});
test('CET preserves canonical links and does not claim incident is active',()=>{
 const path='/noticias/2026/12/17/obra.aspx';
 const rows=parseCet('<div class="boxItemNoticia"><a href="'+path+'">Avenida Teste será interditada</a><a href="'+path+'">Comunicado com descrição.</a></div>',now);
 assert.equal(rows.length,1);assert.match(rows[0].status,/Comunicado/);assert.ok(rows[0].url.startsWith('https://www.cetsp.com.br/'));
});
test('nearby and road-name matches remain proximity evidence',()=>{
 const rows=[{id:'a',points:[[-23.5,-46.6]]},{id:'b',points:[[-23.7,-46.7]]}];
 assert.deepEqual(nearAlerts(rows,[-23.5,-46.6],500).map(r=>r.id),['a']);
 const hit=roadMentionHits([{name:'Avenida Teste Grande, 500'}],[{source:'CGE',street:'AV TESTE GRANDE',description:'Ativo'}]);
 assert.match(hit[0].description,/não confirmados/);
});
test('cache shares concurrent requests, throttles and distinguishes error from zero alerts',async()=>{
 let n=0,t=0;const source=cacheSource(async()=>{n++;if(n===2)throw Error('HTTP 403');return [];},100,()=>t);
 const [a,b]=await Promise.all([source(),source()]);assert.equal(a.ok,true);assert.equal(b.ok,true);assert.equal(n,1);
 t=20;await source();assert.equal(n,1);t=110;const fail=await source();assert.equal(fail.ok,false);assert.equal(fail.reason,'HTTP 403');
});
test('GPS requires three distinct fresh samples, both directional paths and sustained divergence',()=>{
 const g=createGpsMonitor(),route=[[-23.5,-46.6],[-23.5,-46.58]],paths=[{direction:0,points:route},{direction:1,points:[...route].reverse()}],line={id:'1',code:'477P-10'};
 const v=t=>({prefix:'123',line:'477P-10',lat:-23.503,lon:-46.59,capturedAt:new Date(t).toISOString()});
 assert.equal(g(line,paths,[v(now)],now).length,0);
 assert.equal(g(line,paths,[v(now)],now+10000).length,0);
 assert.equal(g(line,paths,[v(now+30000)],now+30000).length,0);
 assert.equal(g(line,paths,[v(now+60000)],now+60000).length,1);
 assert.equal(g(line,paths,[{...v(now+90000),lat:-23.5}],now+90000).length,0);
 assert.equal(g(line,paths.slice(0,1),[v(now+90000)],now+90000).length,0);
});
