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
const badge=l=>'<span class="journey-line" style="--route-color:'+safeColor(l.color)+';--route-ink:'+ink(l.color)+'">'+icon('bus')+esc(l.line)+(l.source&&l.source!=='SPTrans'?' · '+esc(l.source):'')+'</span>';
const step=(kind,title,sub,extra='',color='')=>'<div class="journey-step" style="--step-color:'+safeColor(color)+'"><span class="journey-node '+kind+'">'+icon(kind)+'</span><div class="journey-text"><b>'+esc(title)+'</b><small>'+esc(sub)+'</small>'+extra+'</div></div>';
export function routeMarkup(p,i,now=Date.now(),label=i===0?'Mais rápido':'Alternativa '+(i+1)){
 const first=p.legs[0],start=p.walkStartMinutes??walk(p.walkStart),end=p.walkEndMinutes??walk(p.walkEnd);
 let t=now+start*60000;
 const ride=p.legs.reduce((n,l)=>n+l.minutes,0),waiting=p.legs.reduce((n,l)=>n+l.wait,0);
 const steps=[step('pin',p.origin.name,'Origem'),step('walk','Caminhe até '+first.from.name,meters(p.walkStart)+' · cerca de '+duration(start))];
 p.legs.forEach((l,j)=>{
  if(j){const tr=p.connections?.[j-1]||p.transfer,mins=tr?.minutes||0,buffer=tr?.buffer??4;t+=(mins+buffer)*60000;steps.push(step('transfer',mins?'Caminhe até '+tr.to.name:'Baldeação no mesmo ponto',mins?meters(tr.meters)+' · '+duration(mins)+' a pé · '+duration(buffer)+' para a troca':'Reserve '+duration(buffer)+' para a troca de ônibus'));}
  t+=l.wait*60000;
  const extra='<div class="journey-ride">'+badge(l)+'<span>'+esc(l.destination)+'</span></div><div class="journey-stops">'+esc(Math.max(0,l.stops.length-1))+' paradas · '+duration(l.minutes)+'</div>';
  steps.push(step('bus','Embarque: '+l.from.name,'~'+clock(t)+' · espera estimada '+duration(l.wait),extra,l.color));
  t+=l.minutes*60000;
  steps.push(step('pin','Desembarque: '+l.to.name,'~'+clock(t),'',l.color));
 });
 steps.push(step('walk','Caminhe até o destino',meters(p.walkEnd)+' · cerca de '+duration(end)),step('pin',p.dest.name,'Chegada estimada ~'+clock(now+p.minutes*60000)));
 return '<button class="journey-select" type="button" aria-pressed="false"><span class="journey-summary"><span class="journey-duration"><strong>'+duration(p.minutes)+'</strong><span class="journey-label">'+esc(label)+'</span></span><span class="journey-hours">'+clock(now)+' – '+clock(now+p.minutes*60000)+'</span></span><span class="journey-strip"><span class="journey-walk">'+icon('walk')+duration(start)+'</span>'+p.legs.map((l,j)=>{const tr=p.connections?.[j-1]||p.transfer;return icon('arrow')+(j&&tr?.minutes?'<span class="journey-walk">'+icon('walk')+duration(tr.minutes)+'</span>'+icon('arrow'):'')+badge(l);}).join('')+icon('arrow')+'<span class="journey-walk">'+icon('walk')+duration(end)+'</span></span><span class="journey-meta">'+(p.transfers?p.transfers+(p.transfers===1?' baldeação':' baldeações'):'Direto')+' · '+meters(p.walking)+' a pé · '+duration(ride)+' no ônibus · '+duration(waiting)+' de espera</span></button><details class="journey-details"><summary>Etapas do trajeto</summary><div class="journey-timeline">'+steps.join('')+'</div></details>';
}
