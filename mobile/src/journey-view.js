import {walkInfo,walkTotal} from './journey-navigation.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const symbols={
 walk:'<circle cx="12" cy="4" r="2"/><path d="m9 22 3-8 3 8M7 12l4-5 4 2 3 4M11 7l1 7"/>',
 bus:'<rect x="4" y="3" width="16" height="16" rx="3"/><path d="M4 11h16M7 19v2m10-2v2M7 15h1m8 0h1"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
 transfer:'<path d="M3 8h17l-4-4M21 16H4l4 4"/>',
 arrow:'<path d="m9 6 6 6-6 6"/>'
};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+symbols[name]+'</svg>';
export const safeColor=c=>/^#[0-9a-f]{6}$/i.test(c||'')?c:'#174b65';
export function duration(n){if(!Number.isFinite(n)||n<0)return '—';const m=Math.round(n),h=Math.floor(m/60),r=m%60;return h?h+' h'+(r?' '+r+' min':''):m+' min';}
const clock=ms=>new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'America/Sao_Paulo'}).format(ms);
const walk=m=>Math.ceil(m/75);
const meters=m=>m>=1000?(m/1000).toLocaleString('pt-BR',{maximumFractionDigits:1})+' km':m+' m';
const ink=c=>{const rgb=safeColor(c).slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179?'#17242a':'#fff';};
const badge=l=>'<span class="journey-line" style="--route-color:'+safeColor(l.lineColor||l.color)+';--route-ink:'+ink(l.lineColor||l.color)+'">'+icon('bus')+esc(l.line)+(l.source&&l.source!=='SPTrans'?' · '+esc(l.source):'')+'</span>';
const step=(kind,id,time,title,sub,extra='',color='',durationLabel='')=>'<div class="journey-step step-'+kind+'" style="--step-color:'+safeColor(color)+'"><time>'+esc(time)+'</time><span class="journey-node '+kind+'">'+icon(kind)+'</span><button type="button" data-journey-step="'+id+'" class="journey-text"><span class="journey-step-icon">'+icon(kind)+'</span><span class="journey-step-copy"><b>'+esc(title)+'</b><small>'+esc(sub)+'</small>'+extra+'</span>'+(durationLabel?'<span class="journey-step-duration">'+esc(durationLabel)+'</span>':'')+'<span class="journey-chevron" aria-hidden="true">›</span></button></div>';
const walkText=r=>meters(r.meters)+' · '+duration(r.minutes)+(r.approximate?' · aprox.':'');
const firstBoarding=p=>p.legs[0]?.waitSource==='live'?'Embarque ao vivo':'Horário estimado';
const transferText=p=>p.transfers?p.transfers+(p.transfers===1?' baldeação':' baldeações'):'Direto';
export function topSummary(p,now){
 return '<div class="journey-top-time"><strong>'+duration(p.minutes)+'</strong><small>'+clock(now)+' – '+clock(now+p.minutes*60000)+'</small></div><div class="journey-top-lines"><div>'+p.legs.map(badge).join('<span class="journey-top-arrow">›</span>')+'</div><small>'+transferText(p)+' · '+meters(walkTotal(p))+' a pé'+(!p.walkRoutes||Object.values(p.walkRoutes).some(r=>r.approximate)?' (aprox.)':'')+'</small></div>';
}
export function renderTripEta(root,eta){
 const value=root?.querySelector('.journey-top-time strong'),label=root?.querySelector('.journey-top-time small');
 if(!value||!label)return;
 const text=eta?duration(Math.ceil(eta.minutes)):'—';
 const detail=eta?(eta.arrived?'Desembarque agora':'Chegada prevista '+clock(eta.arrivalAt)):'Previsão indisponível';
 if(value.textContent!==text)value.textContent=text;
 if(label.textContent!==detail)label.textContent=detail;
}
export function journeyInspectionTarget(plan,key){
 const i=/^(board|alight)-(\d+)$/.exec(key);
 const leg=i?plan?.legs?.[Number(i[2])]:null;
 const p=key==='dest'?plan?.dest:i?.[1]==='board'?leg?.from:leg?.to;
 if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||Math.abs(p.lat)>90||Math.abs(p.lon)>180)return null;
 if(i&&p.id==null)return null;
 return {point:p,stopId:i?String(p.id):null};
}
const inspect=(id,label)=>'<div class="journey-inspect-action"><button type="button" class="btn ghost small" data-journey-inspect="'+id+'">'+label+' ›</button></div>';
export function routeMarkup(p,i,now=Date.now(),label=i===0?'Mais rápido':'Alternativa '+(i+1)){
 const first=p.legs[0],start=p.walkStartMinutes??walk(p.walkStart),end=p.walkEndMinutes??walk(p.walkEnd);
 const startInfo=walkInfo(p,'walk-start',p.walkStart,start),endInfo=walkInfo(p,'walk-end',p.walkEnd,end);
 let t=now;
 const ride=p.legs.reduce((n,l)=>n+l.minutes,0),waiting=p.legs.reduce((n,l)=>n+l.wait,0),boarding=first.boardAt??now+(start+first.wait)*60000;
 const steps=[step('pin','origin',clock(now),'Origem',p.origin.name,'','#168346'),step('walk','walk-start',clock(t),'Caminhe '+duration(startInfo.minutes)+' até o ponto',first.from.name+' · '+walkText(startInfo),'','#52616d')];
 t+=start*60000;
 p.legs.forEach((l,j)=>{
  if(j){const tr=p.connections?.[j-1]||(j===1?p.transfer:null),mins=tr?.minutes||0,buffer=tr?.buffer??4,r=walkInfo(p,'walk-'+j,tr?.meters||0,mins);steps.push(step('transfer','walk-'+j,clock(t),mins?'Caminhe até o próximo ponto':'Baldeação no mesmo ponto',mins?tr.to.name+' · '+walkText(r):'Reserve '+duration(buffer)+' para trocar de ônibus','','#a85413'));t+=(mins+buffer)*60000;}
  t+=l.wait*60000;
  const extra='<span class="journey-stops">'+esc(Math.max(0,l.stops.length-1))+' paradas · '+duration(l.minutes)+' no ônibus · espera '+duration(l.wait)+'</span>';
  steps.push(step('bus','bus-'+j,clock(t),'Pegue a linha '+l.line,'Sentido '+l.destination+' · '+l.from.name+(l.source?' · '+l.source:''),extra,l.color,'≈ '+duration(l.minutes)));
  if(journeyInspectionTarget(p,'board-'+j))steps.push(inspect('board-'+j,'Ver próximas chegadas neste ponto'));
  t+=l.minutes*60000;
  steps.push(step(j<p.legs.length-1?'transfer':'pin','alight-'+j,clock(t),j<p.legs.length-1?'Desça para a baldeação':'Desça no ponto',l.to.name,'',j<p.legs.length-1?'#a85413':l.color));
  if(journeyInspectionTarget(p,'alight-'+j))steps.push(inspect('alight-'+j,'Ver próximas chegadas neste ponto'));
 });
 steps.push(step('walk','walk-end',clock(t),'Caminhe '+duration(endInfo.minutes)+' até o destino',walkText(endInfo),'','#52616d'),step('pin','dest',clock(now+p.minutes*60000),'Chegada ao destino',p.dest.name,'','#c83232'));
 if(journeyInspectionTarget(p,'dest'))steps.push(inspect('dest','Ver pontos de ônibus próximos'));
 return '<button class="journey-select" type="button" aria-pressed="false"><span class="journey-summary"><span class="journey-duration"><strong>'+duration(p.minutes)+'</strong><span class="journey-label">'+esc(label)+'</span></span><span class="journey-hours">'+clock(now)+' – '+clock(now+p.minutes*60000)+'</span></span><span class="journey-strip"><span class="journey-walk">'+icon('walk')+duration(startInfo.minutes)+'</span>'+p.legs.map((l,j)=>icon('arrow')+(j?'<span class="journey-walk">'+icon('walk')+duration(walkInfo(p,'walk-'+j,p.connections?.[j-1]?.meters||0,p.connections?.[j-1]?.minutes||0).minutes)+'</span>'+icon('arrow'):'')+badge(l)).join('')+icon('arrow')+'<span class="journey-walk">'+icon('walk')+duration(endInfo.minutes)+'</span></span><span class="journey-meta">'+transferText(p)+' · '+meters(walkTotal(p))+' a pé · '+duration(ride)+' no ônibus · '+duration(waiting)+' de espera</span><span class="journey-board-time">'+esc(firstBoarding(p))+' · '+clock(boarding)+' · '+esc(first.from.name)+'</span></button><details class="journey-details"><summary>Etapas do trajeto</summary><div class="journey-timeline">'+steps.join('')+'</div></details>';
}
