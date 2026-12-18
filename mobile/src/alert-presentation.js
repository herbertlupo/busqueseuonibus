// Presentation only: preserve the full source record for details and status checks.
const normalize=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const unique=a=>[...new Set(a.filter(Boolean))];
const dayFormat=t=>new Date(t).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',timeZone:'America/Sao_Paulo'});
const timeFormat=t=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'});
export function alertStyle(r){
 const s=normalize(r.label+' '+r.status);
 if(/alagamento intransitavel|interdicao|(?:sera|totalmente|estara) interditad|bloqueio|acidente|cancelamento|via fechada/.test(s))return {icon:/alagamento/.test(s)?'water':/acidente/.test(s)?'warning':'closed',tone:'danger',rank:0,color:'#c2413b'};
 if(/alagamento/.test(s))return {icon:'water',tone:'warning',rank:1,color:'#b45309'};
 if(/desvio|fora do tracado|alteracao de itinerario/.test(s))return {icon:'route',tone:'warning',rank:1,color:'#b45309'};
 if(/obra|faixa interditada|manutencao/.test(s))return {icon:'works',tone:'warning',rank:2,color:'#b45309'};
 if(/congestionamento|velocidade baixa|lentidao|transito lento/.test(s))return {icon:'traffic',tone:'warning',rank:3,color:'#b45309'};
 if(/gps|falha de transmissao/.test(s))return {icon:'gps',tone:'warning',rank:2,color:'#b45309'};
 return {icon:'info',tone:'neutral',rank:4,color:'#31717a'};
}
const distanceText=d=>d>=1000?(d/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' km':Math.max(0,Math.round(d/10)*10)+' m';
export function alertPresentation(r,now=Date.now()){
 const label=String(r.label||'Aviso'),parts=label.split(' · '),style=alertStyle(r),codes=unique([r.line,...(r.lines||[])]);
 let title=label,place='',direction='';
 if(r.source==='TomTom'||r.source==='SPTrans'||r.source==='SPTrans trânsito'||r.source==='CGE'){
  title=parts.shift()||'Ocorrência';place=parts.join(' · ');
  if(/^Velocidade baixa/i.test(title)){title='Trânsito lento';place=parts.join(' · ');}
 }
 if(r.source==='GPS BusqueSeuÔnibus'){title='Possível desvio';place='Fora do trajeto cadastrado';}
 if(r.source==='SPTrans informativos'){
  const kind=normalize(label);
  if(/retorno ao itinerario/.test(kind))title='Retorno ao trajeto normal';
  else if(/desvio/.test(kind))title='Desvio de itinerário';
  else if(/alteracao de itinerario/.test(kind))title='Alteração de itinerário';
  else if(/alteracao de ponto|mudanca de ponto/.test(kind))title='Mudança de ponto';
  if(title!==label&&codes.length===0)place=label;
  const body=normalize(r.description);
  if(codes.length===1){if(/\bida\s*:\s*sem alteracao/.test(body)&&/\bvolta\s*:/.test(body)&&!/\bvolta\s*:\s*sem alteracao/.test(body))direction='Volta';
   else if(/\bvolta\s*:\s*sem alteracao/.test(body)&&/\bida\s*:/.test(body)&&!/\bida\s*:\s*sem alteracao/.test(body))direction='Ida';}
 }
 if(r.source==='ARTESP')title=label.charAt(0).toUpperCase()+label.slice(1).toLocaleLowerCase('pt-BR');
 let status='';
 const upcoming=(r.windows||[]).filter(w=>w.start>now).sort((a,b)=>a.start-b.start)[0];
 if((r.windows||[]).some(w=>w.start<=now&&w.end>now))status='Em vigor';
 else if(upcoming)status=dayFormat(upcoming.start)+' às '+timeFormat(upcoming.start);
 else if(/programado/i.test(r.status||''))status='Programado';
 else if(/confirme vigência/i.test(r.status||''))status='Confirme a vigência';
 else if(/^Comunicado/i.test(r.status||''))status=r.status;
 else if(r.source==='GPS BusqueSeuÔnibus')status='Não confirmado';
 if(r.possibleImpact)status=status?status+' · Possível impacto':'Possível impacto';
 const codeText=codes.length?(codes.length===1?'Linha ':'Linhas ')+codes.slice(0,3).join(', ')+(codes.length>3?' +'+(codes.length-3):''):'';
 const subtitle=unique([codeText,direction,place,Number.isFinite(r.distance)?distanceText(r.distance):'']).join(' · ');
 const note=unique([status,r.point?'Sentido incerto':'']).join(' · ');
 return {...style,title,subtitle,note,codes,originalTitle:title!==label?label:''};
}
// The same SPTrans notice may be repeated once per line; group it only in the citywide view.
export function groupOfficial(rows){
 const grouped=new Map();
 for(const row of rows){
  const key=row.source==='SPTrans informativos'&&row.url?'sp:'+row.url:row.id;
  const old=grouped.get(key);
  if(!old){grouped.set(key,{...row,id:key,lines:[...(row.lines||[])]});continue;}
  const lines=unique([...old.lines,...(row.lines||[])]);grouped.set(key,{...old,lines,description:'Consulte o itinerário de cada linha no comunicado oficial.'});
 }
 return [...grouped.values()];
}
export function sortAlerts(rows,now=Date.now()){
 const future=r=>(r.windows?.length&&!r.windows.some(w=>w.start<=now&&w.end>now))||/programado/i.test(r.status||'')?1:0;
 return [...rows].sort((a,b)=>future(a)-future(b)||alertStyle(a).rank-alertStyle(b).rank||(a.distance??Infinity)-(b.distance??Infinity)||(a.start??Infinity)-(b.start??Infinity)||String(a.id).localeCompare(String(b.id)));
}
// Keep different kinds of incidents visible without drawing dozens of overlapping markers.
export function pickMapAlerts(rows,toPixel,max=28,cell=36){
 const used=new Set(),out=[];
 for(const row of sortAlerts(rows)){
  const p=row.at;if(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))continue;
  const pixel=toPixel(p);if(!pixel||!Number.isFinite(pixel.x)||!Number.isFinite(pixel.y))continue;
  const key=Math.floor(pixel.x/cell)+':'+Math.floor(pixel.y/cell);
  if(used.has(key))continue;used.add(key);out.push(row);
  if(out.length>=max)break;
 }
 return out;
}
