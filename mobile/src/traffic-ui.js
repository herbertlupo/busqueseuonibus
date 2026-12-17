import {autoConnect} from './traffic-key.js';
import {remaining,match,incidents,unpack,speeds} from './traffic.js';
import {alertPresentation,alertStyle,groupOfficial,sortAlerts,pickMapAlerts} from './alert-presentation.js';
import {officialSources,officialHits,uniqueAlerts,nearAlerts,cacheSource,roadMentionHits,createGpsMonitor} from './alerts.js';

export async function tomtom(http,key,legs){
 const pts=legs.flatMap(l=>l.points);
 const x=pts.map(p=>p[1]),y=pts.map(p=>p[0]);
 const box=[Math.floor(Math.min(...x)*100-1)/100,Math.floor(Math.min(...y)*100-1)/100,
            Math.ceil(Math.max(...x)*100+1)/100,Math.ceil(Math.max(...y)*100+1)/100];
 if((box[2]-box[0])*(box[3]-box[1])*12400>10000)throw Error('Área muito grande');
 const r=await http.request({
  url:'https://api.tomtom.com/maps/orbis/traffic/incidents/details?apiVersion=2&timeValidity=present&bbox='+box.join(','),
  method:'GET',connectTimeout:6000,readTimeout:10000,
  headers:{'Accept-Language':'en-GB','TomTom-Api-Key':key,Attributes:'incidents(geometry(type,coordinates),properties(id,iconCategory,from,startTime,endTime,events(description)))'}
 });
 if(r.status!==200)throw Object.assign(Error('TomTom'),{status:r.status});
 try{return incidents(typeof r.data==='string'?JSON.parse(r.data):r.data);}catch{throw Object.assign(Error('Payload'),{invalid:true});}
}
// One alert cache serves the map, the notification dialog and the trip planner.
const TTL=300000;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const countLabel=n=>n+' '+(n===1?'aviso':'avisos');
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
function trafficArea(center,legs){
 const pts=legs.flatMap(l=>l.points||[]).filter(valid);
 if(!pts.length&&valid(center))pts.push(center);
 if(!pts.length)return null;
 const min=(i)=>Math.floor(Math.min(...pts.map(p=>p[i]))*10)/10-.02;
 const max=(i)=>Math.ceil(Math.max(...pts.map(p=>p[i]))*10)/10+.02;
 const area=[[min(0),min(1)],[max(0),max(1)]];
 if((area[1][0]-area[0][0])*(area[1][1]-area[0][1])*12400>9000)return null;
 return {key:JSON.stringify(area),legs:[{points:area}]};
}
const glyphs={
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
 warning:'<path d="M10.3 3.9 2.5 18a1.5 1.5 0 0 0 1.3 2.2h16.4a1.5 1.5 0 0 0 1.3-2.2L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 3h.01"/>',
 closed:'<circle cx="12" cy="12" r="9"/><path d="M7 7l10 10"/>',
 water:'<path d="M2 12c3-3 5 3 9 0s6 3 11 0M2 18c3-3 5 3 9 0s6 3 11 0M12 2c-3 4-3 6 0 6s3-2 0-6Z"/>',
 route:'<path d="M4 20v-5a4 4 0 0 1 4-4h8a4 4 0 0 0 4-4V3M16 7l4-4 4 4M4 4v4"/>',
 works:'<path d="M3 18h18M5 18l4-13h6l4 13M8 10h8M7 14h10"/>',
 traffic:'<rect x="7" y="2" width="10" height="20" rx="4"/><circle cx="12" cy="7" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="17" r="1"/>',
 gps:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
 check:'<path d="m5 12 4 4L19 6"/>',
 chevron:'<path d="m9 18 6-6-6-6"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>'
};
function icon(name,cls='bso-alert-icon'){
 const wrap=el('span',cls);wrap.setAttribute('aria-hidden','true');
 wrap.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(glyphs[name]||glyphs.info)+'</svg>';
 return wrap;
}
function rowView(r){
 const display=alertPresentation(r),detail=el('div','bso-alert-detail');
 const note=display.note.replace(/(?: · )?Sentido incerto/g,'');
 const description=String(r.description||'').trim();
 if(description&&description!==r.label&&description!==display.title&&description!==display.subtitle){
  const lines=[...new Set(description.split(/\n+/).map(line=>line.trim()).filter(Boolean))];
  detail.append(el('p','',lines.join('\n')));
 }
 if(r.windows?.length){
  const format=t=>new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  detail.append(el('p','',r.windows.map(w=>format(w.start)+' – '+format(w.end)).join(' · ')));
 }
 if(display.codes.length>3)detail.append(el('p','','Linhas: '+display.codes.join(', ')));
 if(r.url){const a=el('a','bso-alert-original','Ver comunicado oficial');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';detail.append(a);}
 const expandable=detail.childElementCount>0;
 const item=el(expandable?'details':'div','bso-alert-item');
 item.dataset.alertId=r.id||'';item.dataset.tone=display.tone;
 const summary=el(expandable?'summary':'div','bso-alert-row'),main=el('div','bso-alert-main');
 main.append(el('strong','bso-alert-title',display.title));
 if(display.subtitle)main.append(el('span','bso-alert-subtitle',display.subtitle));
 if(note)main.append(el('span','bso-alert-note',note));
 summary.append(icon(display.icon,'bso-alert-symbol'),main);
 item.append(summary);
 if(expandable){summary.append(icon('chevron','bso-alert-chevron'));item.append(detail);}
 return item;
}
function section(title,rows,limit=5,key=''){
 const block=el('section','bso-alert-section');if(title)block.append(el('h3','bso-alert-section-title',title));
 for(const row of rows.slice(0,limit))block.append(rowView(row));
 if(rows.length>limit){
  const more=el('details','bso-alert-more');more.dataset.alertId='more:'+key;
  more.append(el('summary','','Ver mais '+(rows.length-limit)));
  const list=el('div','bso-alert-list');for(const row of rows.slice(limit))list.append(rowView(row));
  more.append(list);block.append(more);
 }
 return block;
}
function setContent(container,signature,build){
 if(container.dataset.alertSignature===signature)return;
 const open=new Set([...container.querySelectorAll('details[open][data-alert-id]')].map(d=>d.dataset.alertId));
 container.dataset.alertSignature=signature;container.replaceChildren(...build());
 for(const d of container.querySelectorAll('details[data-alert-id]'))if(open.has(d.dataset.alertId))d.open=true;
}
const signature=rows=>JSON.stringify(rows.map(r=>[r.id,r.label,r.status,r.line,r.lines,r.description,r.point,r.distance==null?null:Math.round(r.distance/10),r.possibleImpact,r.windows]));
export function installTraffic(http,live){
 const settings=document.getElementById('mobileSettings'),root=document.getElementById('explore');
 const connectionPanel=el('details','bso-connections'),connectionSummary=el('summary','','Conexões dos avisos');
 const indicator=el('p','bso-connection-row');indicator.setAttribute('role','status');
 const otherStatus=el('div','bso-source-status');connectionPanel.append(connectionSummary,indicator,otherStatus);
 const mapToggle=el('input');mapToggle.type='checkbox';mapToggle.checked=true;
 const mapLabel=el('label','bso-map-switch');mapLabel.append(mapToggle,el('span','','Mostrar avisos no mapa'));connectionPanel.append(mapLabel);settings.append(connectionPanel);
 const button=el('button','icon-btn bso-alert-button');button.type='button';button.append(icon('bell'),el('span','bso-alert-button-label','Avisos'));
 const badge=el('span','bso-alert-count');badge.hidden=true;button.append(badge);
 const headerRight=document.querySelector('.header-right');if(headerRight)headerRight.insertBefore(button,headerRight.querySelector('.settings-gear'));else document.querySelector('.quick')?.append(button);
 button.title='Avisos';button.setAttribute('aria-label','Avisos');
 const dialog=el('dialog','settings-dialog bso-alert-dialog');dialog.setAttribute('aria-labelledby','bsoAlertsTitle');
 const header=el('div','bso-alert-heading'),title=el('h2','','Avisos'),close=el('button','icon-btn bso-alert-close');title.id='bsoAlertsTitle';close.type='button';close.setAttribute('aria-label','Fechar avisos');close.append(icon('close'));header.append(title,close);
 const info=el('p','bso-alert-status');info.setAttribute('role','status');info.hidden=true;
 const body=el('div','bso-alert-list');dialog.append(header,info,body);document.body.append(dialog);
 const tripPanel=el('section','bso-alert-inline');tripPanel.hidden=true;document.querySelector('.smart-journey')?.append(tripPanel);
 const connections=officialSources(http);
 connections['SPTrans trânsito']=cacheSource(async()=>speeds(await unpack(await live.kmz())),TTL);
 let map,leaflet,layer,showMap=true,context={},plan,state,areaRows=[],areaResult=null,areaKey='',trafficPending=null,trafficAt=0,areaSeq=0,previous='',isRefreshing=false;
 const results=new Map(),pending=new Set(),registrations=new WeakMap(),gpsMonitor=createGpsMonitor();let gpsRows=[],gpsLine=null;
 const activePlan=()=>!!plan&&!!window.BSO_IS_ACTIVE_JOURNEY_MAP?.(plan)&&root.classList.contains('show-route');
 const routeLegs=()=>activePlan()?remaining(plan,state):context.legs||[];
 const lineRefs=()=>activePlan()?remaining(plan,state):context.lines||[];
 const center=()=>map?[map.getCenter().lat,map.getCenter().lng]:context.position;
 const connection=autoConnect((key,legs)=>tomtom(http,key,legs),indicator);
 function officialRows(){const now=Date.now();return uniqueAlerts([...results.values()].flatMap(r=>r.ok?r.rows:[]).filter(r=>r.official&&(!r.windows?.length||r.windows.some(w=>w.end>now))).map(r=>r.windows?.length?{...r,status:r.windows.some(w=>w.start<=now&&w.end>now)?'Em vigor':'Programado'}:r));}
 function roads(){const now=Date.now();return uniqueAlerts([...areaRows.filter(r=>!r.end||r.end>now),...(results.get('SPTrans trânsito')?.rows||[])]);}
 function hits(lines,legs=[]){return uniqueAlerts([...officialHits(lines,officialRows()),...match(legs,roads()),...roadMentionHits(legs.flatMap(l=>l.stops||[]),officialRows())]);}
 function relevant(){
  if(!activePlan()&&context.stop){
   const position=context.position;
   const notices=uniqueAlerts([...officialHits(lineRefs(),officialRows()),...roadMentionHits([context.stop],officialRows())]);
   return notices.filter(r=>!/^Retorno ao trajeto normal/.test(alertPresentation(r).title))
    .concat(position?nearAlerts(roads(),position,350).map(r=>({...r,point:true})):[]);
  }
  return hits(lineRefs(),routeLegs()).concat(!activePlan()&&context.lines?.some(l=>l.id===gpsLine)?gpsRows.filter(r=>r.end>Date.now()):[]);
 }
 function statuses(){
  const statusRows=Object.keys(connections).map(name=>{
   const r=results.get(name),text=pending.has(name)&&!r?'Conectando…':!r?'Aguardando':r.ok?(r.partial?'Conectada · parcial':'Conectada'):'Desconectada · '+r.reason;
   const p=el('p','bso-connection-row');p.append(el('strong','',name),el('span',r?.ok?'bso-online':r?'bso-offline':'',text));return p;
  });
  const connected=[...results.values()].filter(r=>r.ok).length+(indicator.textContent==='TomTom · Conectada'?1:0);
  connectionSummary.textContent='Conexões dos avisos · '+connected+'/'+(Object.keys(connections).length+1);
  otherStatus.replaceChildren(...statusRows);
 }
 let markerSignature='',tripMarkerSignature='',renderQueued=false;
 function render(){
  if(renderQueued)return;renderQueued=true;
  const schedule=typeof requestAnimationFrame==='function'?requestAnimationFrame:fn=>setTimeout(fn,0);
  schedule(()=>{renderQueued=false;renderNow();});
 }
 function renderNow(){
  const inTrip=activePlan(),rows=sortAlerts(uniqueAlerts(relevant())),near=sortAlerts(nearAlerts(roads(),center(),2500));
  const relevantIds=new Set(rows.map(r=>r.id)),local=near.filter(r=>!relevantIds.has(r.id));
  const total=rows.length+local.length;
  badge.hidden=!(rows.length||(!inTrip&&!context.stop&&!context.lines?.length&&local.length));
  badge.textContent='';
  button.setAttribute('aria-label','Avisos'+(total?' · '+countLabel(total):''));
  if(settings.open)statuses();
  function inline(container,visible){
   if(!container)return;
   const urgent=visible&&rows.find(r=>alertStyle(r).rank<=1&&!/programado|confirme/i.test(r.status||''));
   container.hidden=!urgent;
   if(!urgent)return;
   setContent(container,signature([urgent]),()=>{
    const alert=alertPresentation(urgent),link=el('button','alert-jump');link.type='button';
    link.append(icon(alert.icon,'bso-alert-symbol'),el('span','',alert.title+(alert.subtitle?' · '+alert.subtitle:'')),icon('chevron','bso-alert-chevron'));
    link.onclick=()=>button.click();return [link];
   });
  }
  inline(tripPanel,inTrip);
  if(inTrip){
   const selected=showMap&&map?pickMapAlerts(rows.filter(r=>valid(r.at)),p=>map.latLngToContainerPoint(p),24):[];
   const key=JSON.stringify(selected.map(r=>[r.id,r.at,r.label,r.status]))+'|'+String(showMap);
   if(key!==tripMarkerSignature){tripMarkerSignature=key;window.BSO_MARK_TRAFFIC?.(plan,selected);}
  }else tripMarkerSignature='';
  for(const node of document.querySelectorAll('[data-bso-alerts]')){
   const reg=registrations.get(node);if(!reg)continue;
   const list=uniqueAlerts([...hits(reg.lines,reg.legs),...(reg.position?nearAlerts(roads(),reg.position,350):[])]);
   node.hidden=!list.length;
   if(list.length){node.textContent=countLabel(list.length);node.title=list.map(r=>alertPresentation(r).title).join('\n');}else node.textContent='';
  }
  inline(document.getElementById('bso-line-alerts'),!inTrip&&!context.stop);
  if(map&&layer){
   const selected=[];
   if(showMap&&!inTrip&&map.getZoom()>=13){
    const b=map.getBounds(),c=center();
    const candidates=roads().concat(gpsRows.filter(r=>r.end>Date.now()&&context.lines?.some(l=>l.id===gpsLine))).flatMap(r=>{
     const points=(r.points||[]).filter(p=>valid(p)&&b.contains(p));if(!points.length)return [];
     const at=points.sort((a,b)=>map.distance(c,a)-map.distance(c,b))[0];return [{...r,at,distance:map.distance(c,at)}];
    });
    selected.push(...pickMapAlerts(candidates,p=>map.latLngToContainerPoint(p),28));
   }
   const key=JSON.stringify(selected.map(r=>[r.id,r.at,r.label,r.status]));
   if(key!==markerSignature){markerSignature=key;layer.clearLayers();
    for(const r of selected)leaflet.circleMarker(r.at,{radius:6,color:'#fff',weight:2,fillColor:alertStyle(r).color,fillOpacity:.95}).addTo(layer).bindPopup(rowView(r));
   }
  }
  if(!dialog.open)return;
  const visible=rows.concat(local),shownIds=new Set(visible.map(r=>r.id)),shownUrls=new Set(visible.filter(r=>r.source==='SPTrans informativos').map(r=>r.url));
  const other=sortAlerts(groupOfficial(officialRows().filter(r=>!shownIds.has(r.id)&&!(r.source==='SPTrans informativos'&&shownUrls.has(r.url)))));
  const loading=!!(pending.size||trafficPending)&&!visible.length;
  const unavailable=[...results.values()].filter(r=>!r.ok).length+(areaResult&&!areaResult.ok?1:0);
  const anySuccess=[...results.values()].some(r=>r.ok)||areaResult?.ok;
  const noLocal=!visible.length;
  // Only a small, single availability note when needed. Detailed reasons stay in Settings.
  const status=unavailable&&visible.length?'Consulta parcial':'';
  info.hidden=!status;info.textContent=status;
  const scopeTitle=inTrip?'No trajeto':context.stop?'Perto do ponto':'Na linha';
  const empty=loading?'Buscando avisos…':!anySuccess&&unavailable?'Avisos indisponíveis':'Nenhum aviso na área';
  const key=scopeTitle+empty+signature(rows)+signature(local)+signature(other);
  setContent(body,key,()=>{
   const children=[];
   if(context.stop&&!inTrip){
    const nearby=rows.filter(r=>r.point),lines=rows.filter(r=>!r.point);
    if(nearby.length)children.push(section(scopeTitle,nearby,3,'point'));
    if(lines.length)children.push(section('Nas linhas do ponto',lines,3,'lines'));
   }else if(rows.length)children.push(section(scopeTitle,rows,5,'context'));
   if(local.length)children.push(section('Nesta área',local,5,'near'));
   if(noLocal){const box=el('div','bso-alert-empty');box.append(icon(loading?'gps':!anySuccess&&unavailable?'info':'check','bso-empty-symbol'),el('strong','',empty));
    if(!loading&&unavailable&&anySuccess)box.append(el('span','bso-alert-subtitle','Consulta parcial'));
    children.push(box);}
   if(other.length){
    const all=el('details','bso-alert-other');all.dataset.alertId='official';all.append(el('summary','','Outros comunicados'),section('',other,10,'official'));children.push(all);
   }
   return children;
  });
 }
 window.BSO_ALERT_POPUP=rowView;
 window.BSO_ALERT_COLOR=r=>alertStyle(r).color;
 async function refreshOfficial(force=false){
  await Promise.all(Object.entries(connections).map(async([name,run])=>{
   if(pending.has(name))return;pending.add(name);render();
   try{results.set(name,await run(force));}finally{pending.delete(name);render();}
  }));
 }
 async function refreshArea(force=false){
  const area=trafficArea(center(),routeLegs());if(!area)return;
  if(area.key===areaKey&&(trafficPending||(!force&&Date.now()-trafficAt<TTL)))return;
  const seq=++areaSeq;areaKey=area.key;areaRows=[];areaResult=null;trafficAt=Date.now();
  // No unbounded parallel network calls while panning: last requested area wins.
  if(trafficPending){await trafficPending.catch(()=>{});if(seq!==areaSeq)return;}
  const task=connection.report(area.legs);
  trafficPending=task;render();
  try{const rows=await task;if(seq===areaSeq){areaRows=rows;areaResult={ok:true};}}
  catch{if(seq===areaSeq)areaResult={ok:false};}
  finally{if(trafficPending===task)trafficPending=null;render();}
 }
 async function refresh(force=false){
  if(document.hidden)return;
  isRefreshing=true;
  try{await Promise.all([refreshOfficial(force),refreshArea(force)]);}finally{isRefreshing=false;render();}
 }
 let moveTimer;
 window.BSO_ALERT_ATTACH=(m,l)=>{if(map===m)return;map=m;leaflet=l;markerSignature='';layer=l.layerGroup().addTo(m);map.on('moveend',()=>{clearTimeout(moveTimer);moveTimer=setTimeout(()=>{refreshArea().catch(()=>{});render();},450);});refreshArea().catch(()=>{});};
 window.BSO_ALERT_CONTEXT=next=>{context=next||{};if(!context.lines?.some(l=>l.id===gpsLine))gpsRows=[];previous='';render();refreshArea().catch(()=>{});};
 window.BSO_ALERT_GPS=(line,paths,vehicles)=>{gpsLine=line.id;gpsRows=gpsMonitor(line,paths,vehicles);render();};
 let registrationTimer;
 window.BSO_ALERT_REGISTER=(node,lines=[],legs=[],position=null)=>{if(!node)return;node.dataset.bsoAlerts='true';registrations.set(node,{lines,legs,position});clearTimeout(registrationTimer);registrationTimer=setTimeout(render,0);};
 window.BSO_TRAFFIC_PLAN=next=>{if(plan!==next){plan=next;state=null;previous='';tripMarkerSignature='';tripPanel.dataset.alertSignature='';}else tripMarkerSignature='';render();refreshArea().catch(()=>{});};
 window.addEventListener('bso:trip-state',e=>{
  if(!plan||!window.BSO_IS_ACTIVE_JOURNEY_MAP?.(e.detail?.plan))return;
  state=e.detail.state;const key=[state?.active,state?.legIndex,state?.last,state?.phase].join('/');
  if(key!==previous){previous=key;render();refreshArea().catch(()=>{});}
 });
 close.onclick=()=>dialog.close();
 button.onclick=()=>{if(!dialog.open)dialog.showModal();render();refresh().catch(()=>{});};
 root.addEventListener('bso:pane',()=>{render();refreshArea().catch(()=>{});});
 mapToggle.onchange=()=>{showMap=mapToggle.checked;render();};
 new MutationObserver(()=>{if(settings.open){statuses();if(!areaResult&&!trafficPending)connection.recheck();refresh().catch(()=>{});}}).observe(settings,{attributes:true,attributeFilter:['open']});
 window.addEventListener('online',()=>refresh(true).catch(()=>{}));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(()=>{});});
 setInterval(()=>{if(!document.hidden&&!isRefreshing)refresh().catch(()=>{});},TTL);
 // Run automatically even before any itinerary is selected; native HTTP bypasses WebView CORS.
 if(window.BSO_ALERT_MAP){const {map,leaflet}=window.BSO_ALERT_MAP;window.BSO_ALERT_ATTACH(map,leaflet);}else connection.start();
 window.dispatchEvent(new Event('bso:alerts-ready'));
 refresh().catch(()=>{});
}
