// Official public pages. No new credentials, no browser challenge bypass.
export const SP='https://www.sptrans.com.br';
export const CGE='https://www.cgesp.org/v3/alagamentos.jsp';
export const ART='https://ccm.artesp.sp.gov.br/onibus/ocorrencias/';
export const CET='https://www.cetsp.com.br';
const DAY=86400000;
const months=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',aacute:'á',atilde:'ã',acirc:'â',agrave:'à',eacute:'é',ecirc:'ê',iacute:'í',oacute:'ó',otilde:'õ',ocirc:'ô',uacute:'ú',ccedil:'ç',ndash:'–',mdash:'—'};
export function plain(html=''){
 return String(html).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<br\s*\/?\s*>|<\/p\s*>/gi,'\n').replace(/<[^>]*>/g,' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(whole,key)=>{
  if(key[0]==='#'){const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):' ';}
  return named[key.toLowerCase()]||whole;
 }).replace(/[^\S\n]+/g,' ').replace(/ *\n */g,'\n').trim();
}
const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().trim();
const uniq=a=>[...new Set(a)];
export const codes=s=>uniq(norm(s).match(/\b(?:[A-Z]?\d{2,4}[A-Z]?)-\d{2}\b/g)||[]);
export const lineCode=s=>norm(s).replace(/\s/g,'');
const date=(y,m,d,h=0,min=0)=>{const a=Date.parse(`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}T${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}:00-03:00`);return Number.isFinite(a)?a:NaN;};
export const localDay=now=>new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(now);
const localStart=now=>{const [d,m,y]=localDay(now).split('/').map(Number);return date(y,m,d);};
const shortDate=s=>{const m=String(s).match(/(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})/i);return m?date(+m[3],months.indexOf(m[2].toLowerCase())+1,+m[1]):NaN;};
function anchors(html){return [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(([,url,body])=>({url,body,text:plain(body)}));}
function safeUrl(path,base){try{const url=new URL(path,base);return url.origin===new URL(base).origin?url.href:null;}catch{return null;}}
export function spIndex(html,now=Date.now()){
 if(!/alteracoesOP/.test(html))throw Error('Formato de informativos não reconhecido');
 const result=new Map();
 for(const a of anchors(html)){
  if(!/^\/informativos\/[\w-]+\/[\w-]+\/\d+\/$/i.test(a.url))continue;
  const start=shortDate(a.text);
  if(!Number.isFinite(start)||start<localStart(now)-7*DAY||start>localStart(now)+30*DAY)continue;
  const title=plain(a.body.replace(/<small\b[^>]*>[\s\S]*?<\/small>/gi,''));
  if(title)result.set(a.url,{url:SP+a.url,title,start});
 }
 return [...result.values()];
}
// Explicit dates and times only. Unknown duration remains a notice, never an inferred active incident.
export function noticeWindows(text,fallback){
 const header=text.split(/\n|Motivo\s*:/i)[0];
 const dm=header.match(/(?:(\d{1,2})\s*(e|a|até|,)\s*)?(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
 if(!dm)return [];
 const [,first,sep,d,m,y]=dm;
 const endDay=date(+y,+m,+d);
 const startDay=first?date(+y,+m,+first):endDay;
 if(!Number.isFinite(startDay)||!Number.isFinite(endDay)||endDay<startDay||endDay-startDay>31*DAY)return [];
 const t=header.match(/(?:das?\s*)?(\d{1,2})h(?:(\d{2}))?\s*(?:às|até|a)\s*(\d{1,2})h(?:(\d{2}))?/i);
 if(!t)return [];
 const startOffset=(+t[1]*60+ +(t[2]||0))*60000,endOffset=(+t[3]*60+ +(t[4]||0))*60000;
 if(+t[1]>23||+t[3]>24||+(t[2]||0)>59||+(t[4]||0)>59)return [];
 const end=endOffset<=startOffset?endOffset+DAY:endOffset;
 const dates=first&&/^(a|até)$/i.test(sep)?Array.from({length:Math.round((endDay-startDay)/DAY)+1},(_,i)=>startDay+i*DAY):uniq([startDay,endDay]);
 return dates.map(day=>({start:day+startOffset,end:day+end}));
}
export function spNotice(html,entry,now=Date.now()){
 const body=html.match(/<div\s+class=["']col-md-9["'][^>]*>([\s\S]*?)<\/div>\s*<div\s+class=["']col-md-3 sidebar-alteracoesOP/i)?.[1];
 if(!body)throw Error('Detalhe SPTrans não reconhecido');
 const paragraphs=[...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>plain(m[1])).filter(Boolean);
 const content=paragraphs.join('\n');if(!content)throw Error('Informativo vazio');
 const lineIds=uniq([...codes(entry.title),...codes(content)]);
 const windows=noticeWindows(content,entry.start).filter(w=>w.end>now);
 const explicit=noticeWindows(content,entry.start);
 if(explicit.length&&!windows.length)return [];
 // Recent communications with no explicit end should not be considered currently active.
 const status=windows.some(w=>w.start<=now&&w.end>now)?'Em vigor':windows.length||entry.start>now?'Programado':'Comunicado · confirme vigência';
 const base={source:'SPTrans informativos',id:'spnotice:'+entry.url,label:entry.title,url:entry.url,official:true,status,windows,start:entry.start,points:[]};
 const header=paragraphs.slice(0,2).join(' · ');
 if(!lineIds.length)return [{...base,description:content.slice(0,900),lines:[]}];
 return lineIds.map(code=>{
  const parts=paragraphs.filter(p=>codes(p).includes(code));
  const detail=(parts.length?parts:paragraphs.slice(2)).join('\n');
  return {...base,id:base.id+':'+code,lines:[code],description:[header,detail].filter(Boolean).join('\n').slice(0,1200)};
 });
}
export function parseCge(html,now=Date.now()){
 const day=html.match(/name=["']dataBusca["'][^>]*value=["']([^"']+)/i)?.[1];
 if(day!==localDay(now))throw Error('CGE: data da página divergente');
 const blocks=[...html.matchAll(/<div\b[^>]*class=["']ponto-de-alagamento["'][^>]*>([\s\S]*?)<\/div>/gi)];
 if(!blocks.length&&!/Não há registros de alagamentos/i.test(html))throw Error('Formato de alagamentos não reconhecido');
 return blocks.flatMap(([,body])=>{
  const flag=body.match(/class=["']ativo-(intransitavel|transitavel)["']/i)?.[1];
  if(!flag)return [];
  const loc=plain(body.match(/<li\b[^>]*class=["']arial-descr-alag col-local["'][^>]*>([\s\S]*?)<\/li>/i)?.[1]||'').split('\n');
  const desc=plain(body.match(/<li\b[^>]*class=["']arial-descr-alag["'][^>]*>([\s\S]*?)<\/li>/i)?.[1]||'');
  if(!loc[1]||!/^De\s+\d{1,2}:\d{2}\s+a\s*$/i.test(loc[0]))return [];
  return [{id:'cge:'+day+':'+loc.join(':')+desc,source:'CGE',official:true,status:'Ativo',label:'Alagamento '+(flag==='intransitavel'?'intransitável':'transitável')+' · '+loc[1],description:loc[0].replace(/\s+a\s*$/,'')+' · '+desc,street:loc[1],reference:desc.match(/Referência:\s*([^\n]+)/i)?.[1]||'',url:CGE,points:[],lines:[]}];
 });
}
export function parseArtesp(html){
 if(!/Ocorrências Operacionais/i.test(plain(html))||!/Concessão\s*\/\s*Empresa/i.test(plain(html)))throw Error('Portal ARTESP bloqueado ou formato não reconhecido');
 const out=[];
 for(const [,row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
  const cells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>plain(m[1]));
  if(cells.length<9||!/^\d+\/\d{4}$/.test(cells[0])||norm(cells[2])!=='ATIVA')continue;
  if(!cells[6]||!/[0-9]/.test(cells[6]))continue;
  out.push({id:'art:'+cells[0],source:'ARTESP',official:true,status:'Ativa no portal',label:cells[3],description:cells[1]+' · '+cells[5]+' · '+cells[8]+' · código informado; confirme empresa e sentido',lines:[lineCode(cells[6])],url:ART+'?status=Ativa',points:[]});
 }
 return out;
}
export function parseCet(html,now=Date.now()){
 if(!/boxItemNoticia/.test(html))throw Error('Formato de notícias CET não reconhecido');
 const items=new Map();
 for(const a of anchors(html)){
  const m=a.url.match(/^\/noticias\/(\d{4})\/(\d{2})\/(\d{2})\/[^/]+\.aspx$/i);
  if(!m||!a.text)continue;
  const at=date(+m[1],+m[2],+m[3]);if(at<localStart(now)-3*DAY||at>now)continue;
  const url=safeUrl(a.url,CET);if(!url)continue;
  const row=items.get(url);
  if(row){if(a.text.length>row.label.length)row.description=a.text.slice(0,900);continue;}
  if(!/interdit|trânsito|obra|desvio|bloqueio|evento/i.test(a.text))continue;
  items.set(url,{id:'cet:'+url,source:'CET',official:true,status:'Comunicado '+localDay(at),label:a.text.slice(0,230),url,description:'Confira o período e as vias no comunicado oficial.',points:[],lines:[],start:at});
 }
 return [...items.values()];
}
export function officialHits(lines,rows,now=Date.now()){
 const keys=lines.map(l=>({code:lineCode(l.code??l.line),source:l.source||'SPTrans'}));
 return rows.filter(r=>(!r.windows?.length||r.windows.some(w=>w.end>now))&&r.lines?.some(code=>keys.some(l=>l.code===lineCode(code)&&((r.source==='SPTrans informativos'&&l.source==='SPTrans')||(r.source==='ARTESP'&&l.source==='ARTESP')))));
}
export function uniqueAlerts(rows){
 return [...new Map(rows.filter(r=>r?.id).map(r=>[r.id,r])).values()];
}
export function nearAlerts(rows,position,radius=2000){
 if(!position)return [];
 return rows.flatMap(r=>{
  if(!r.points?.length)return [];
  const d=Math.min(...r.points.map(p=>Math.hypot((p[0]-position[0])*111200,(p[1]-position[1])*102000)));
  return d<=radius?[{...r,distance:d}]:[];
 }).sort((a,b)=>a.distance-b.distance);
}
export function cacheSource(load,ttl,now=()=>Date.now()){
 let value,at=0,pending;
 return async(force=false)=>{
  if(pending)return pending;
  if(!force&&value&&now()-at<ttl)return value;
  pending=Promise.resolve().then(load).then(v=>({ok:true,rows:v.rows??v,partial:!!v.partial,at:now()}),e=>({ok:false,rows:[],reason:e?.message||'Sem resposta',at:now()})).then(v=>(value=v,at=now(),v));
  try{return await pending;}finally{pending=null;}
 };
}
async function page(http,url){
 const r=await http.request({url,method:'GET',connectTimeout:7000,readTimeout:12000,headers:{Accept:'text/html,application/xhtml+xml'}});
 if(r.status!==200)throw Error('HTTP '+r.status);
 if(typeof r.data!=='string'||r.data.length>3000000)throw Error('Resposta inválida');
 if(/Verificando o navegador|Just a moment|Attention Required|Access Denied/i.test(r.data.slice(0,5000)))throw Error('Portal restringe acesso automatizado');
 return r.data;
}
async function limited(list,n,fn){
 let index=0;const out=[];
 await Promise.all(Array.from({length:Math.min(n,list.length)},async()=>{while(index<list.length){const item=list[index++];try{out.push({ok:true,value:await fn(item)});}catch(e){out.push({ok:false,reason:e.message});}}}));
 return out;
}
export function officialSources(http){
 const areas=['noroeste','norte','nordeste','leste','sudeste','sul','sudoeste','oeste','varias-areas'];
 const details=new Map();
 return {
  'SPTrans informativos':cacheSource(async()=>{
   const indexes=await limited(areas,3,a=>page(http,SP+'/informativos/'+a+'/').then(s=>spIndex(s)));
   if(!indexes.some(r=>r.ok))throw Error(indexes[0]?.reason||'Sem resposta');
   const all=[...new Map(indexes.flatMap(r=>r.ok?r.value:[]).map(a=>[a.url,a])).values()].sort((a,b)=>Math.abs(a.start-Date.now())-Math.abs(b.start-Date.now()));
   const entries=all.slice(0,45),results=await limited(entries,3,async e=>{
    const old=details.get(e.url);if(old&&Date.now()-old.at<1800000)return spNotice(old.html,e);
    const html=await page(http,e.url);const rows=spNotice(html,e);
    details.set(e.url,{html,at:Date.now()});if(details.size>90)details.delete(details.keys().next().value);
    return rows;
   });
   if(entries.length&&!results.some(r=>r.ok))throw Error(results[0]?.reason||'Detalhes indisponíveis');
   return {rows:uniqueAlerts(results.flatMap(r=>r.ok?r.value:[])),partial:indexes.some(r=>!r.ok)||results.some(r=>!r.ok)||all.length>entries.length};
  },1800000),
  'ARTESP':cacheSource(async()=>({rows:parseArtesp(await page(http,ART+'?status=Ativa')),partial:true}),600000),
  'CGE':cacheSource(async()=>parseCge(await page(http,CGE)),300000),
  'CET':cacheSource(async()=>({rows:parseCet(await page(http,CET+'/')),partial:true}),900000)
 };
}

// A road name in a mapped stop is evidence of possible proximity, not a confirmed detour.
function roadText(s){return norm(s).replace(/\bAVENIDA\b/g,'AV').replace(/\bRUA\b/g,'R').replace(/\bPRACA\b/g,'PC').replace(/\bVIADUTO\b/g,'VD').replace(/\bALAMEDA\b/g,'AL').replace(/[^A-Z0-9 ]/g,' ').replace(/\s+/g,' ').trim();}
export function roadMentionHits(stops,rows){
 const names=uniq(stops.map(s=>roadText(s.name).replace(/\s+\d+.*$/,'')).filter(n=>/^(AV|R|PC|VD|AL)\s+\w/.test(n)&&n.length>=10));
 return rows.filter(r=>['CGE','CET'].includes(r.source)&&names.some(n=>(' '+roadText([r.street,r.label,r.description].join(' '))+' ').includes(' '+n+' '))).map(r=>({...r,possibleImpact:true,description:[r.description,'Via mencionada em um ponto da linha; impacto e trecho exato não confirmados.'].filter(Boolean).join('\n')}));
}
const metric=p=>[p[0]*111200,p[1]*102000];
function segmentDistance(p,a,b){const v=[b[0]-a[0],b[1]-a[1]],n=v[0]**2+v[1]**2,t=Math.max(0,Math.min(1,((p[0]-a[0])*v[0]+(p[1]-a[1])*v[1])/(n||1)));return Math.hypot(p[0]-a[0]-t*v[0],p[1]-a[1]-t*v[1]);}
// Only infer a possible deviation after three different recent GPS measurements,
// sustained for >= 60 seconds, away from all known direction paths and terminals.
export function createGpsMonitor(){
 let key='',samples=new Map();
 return (line,paths,vehicles,now=Date.now())=>{
  if(!line||!Array.isArray(paths)||paths.length<2||new Set(paths.map(p=>String(p.direction))).size<2){samples.clear();return [];}
  const nextKey=JSON.stringify([line.id,paths.map(p=>[p.direction,p.points?.length,p.points?.[0],p.points?.at(-1)])]);
  if(nextKey!==key){key=nextKey;samples.clear();}
  const routes=paths.map(p=>(p.points||[]).filter(x=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite)).map(metric)).filter(p=>p.length>1);
  if(routes.length<2)return [];
  const ends=routes.flatMap(p=>[p[0],p.at(-1)]),out=[];
  const seen=new Set();
  for(const v of vehicles){
   const stamp=Date.parse(v.capturedAt),id=String(v.prefix??'');
   if(!id||v.stale||v.lastKnown||!Number.isFinite(stamp)||stamp>now+5000||now-stamp>90000||!Number.isFinite(v.lat)||!Number.isFinite(v.lon)||lineCode(v.line)!==lineCode(line.code))continue;
   const p=metric([v.lat,v.lon]);seen.add(id);
   let d=Infinity;for(const route of routes)for(let i=1;i<route.length;i++)d=Math.min(d,segmentDistance(p,route[i-1],route[i]));
   if(d<180||ends.some(e=>Math.hypot(e[0]-p[0],e[1]-p[1])<350)){samples.delete(id);continue;}
   let old=samples.get(id);
   if(!old||stamp-old.last>120000)old={first:stamp,last:stamp,count:1};
   else if(stamp>old.last)old={...old,last:stamp,count:old.count+1};
   samples.set(id,old);
   if(old.count>=3&&old.last-old.first>=60000)out.push({id:'gps:'+line.id+':'+id,source:'GPS BusqueSeuÔnibus',official:false,status:'Possível desvio · não confirmado',label:'Veículo fora do traçado cadastrado',description:'Prefixo '+id+' · '+Math.round(d)+' m do traçado. Verifique o GPS e o itinerário oficial; causa não confirmada.',line:line.code,points:[[v.lat,v.lon]],end:stamp+90000});
  }
  for(const id of samples.keys())if(!seen.has(id))samples.delete(id);
  return out;
 };
}
