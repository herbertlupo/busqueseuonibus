import {autoConnect,TOMTOM_RETRY_MS} from './traffic-key.js';
import {remaining,match,incidents,unpack,speeds} from './traffic.js';
import {alertPresentation,alertStyle,sortAlerts} from './alert-presentation.js';
import {officialSources,officialHits,uniqueAlerts,cacheSource,roadMentionHits,createGpsMonitor} from './alerts.js';

import {groupRouteAlerts,isNotifiable,createReadState,trafficSegments,trafficLegend,severity,snapStopToRoute,trafficColorAtStop,journeyStopStyle,trafficPopupSummary} from './route-traffic.js';

export async function tomtom(http,key,legs){
 const pts=legs.flatMap(l=>l.points);
 const x=pts.map(p=>p[1]),y=pts.map(p=>p[0]);
 const box=[Math.floor(Math.min(...x)*100-1)/100,Math.floor(Math.min(...y)*100-1)/100,
            Math.ceil(Math.max(...x)*100+1)/100,Math.ceil(Math.max(...y)*100+1)/100];
 if((box[2]-box[0])*(box[3]-box[1])*12400>10000)throw Error('Área muito grande');
 const r=await http.request({
  url:'https://api.tomtom.com/maps/orbis/traffic/incidents/details?apiVersion=2&timeValidity=present&bbox='+box.join(','),
  method:'GET',connectTimeout:6000,readTimeout:10000,
  headers:{'Accept-Language':'en-GB','TomTom-Api-Key':key,Attributes:'incidents(geometry(type,coordinates),properties(id,iconCategory,from,startTime,endTime,delayInSeconds,events(description)))'}
 });
 if(r.status!==200){
  const retryAfter=Object.entries(r.headers||{}).find(([name])=>name.toLowerCase()==='retry-after')?.[1];
  throw Object.assign(Error('TomTom'),{status:r.status,retryAfter});
 }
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
function rowView(r,onFocus){
 const display=alertPresentation(r),detail=el('div','bso-alert-detail');
 if(/Velocidade baixa|Congestionamento/i.test(r.label||'')){const level=severity(r);display.title=level===3?'Trânsito parado':level===2?'Trânsito intenso':'Trânsito lento';}
 if(r.spans?.length&&Number.isFinite(r.affectedDistance))display.subtitle=[display.subtitle,r.affectedDistance>=1000?(r.affectedDistance/1000).toFixed(1).replace('.',',')+' km':r.affectedDistance+' m'].filter(Boolean).join(' · ');
 const note=[display.note,r.stale?'Dados da última consulta':''].filter(Boolean).join(' · ');
 const description=String(r.description||'').trim();
 if(description&&description!==r.label&&description!==display.title&&description!==display.subtitle){
  const lines=[...new Set(description.split(/\n+/).map(line=>line.trim()).filter(Boolean))];
  detail.append(el('p','',lines.join('\n')));
 }
 if(r.point)detail.append(el('p','','Localização aproximada; extensão e sentido não confirmados.'));
 if(r.stale)detail.append(el('p','','Última consulta disponível; atualização temporariamente indisponível.'));
 if(r.windows?.length){
  const format=t=>new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  detail.append(el('p','',r.windows.map(w=>format(w.start)+' – '+format(w.end)).join(' · ')));
 }
 if(display.codes.length>3)detail.append(el('p','','Linhas: '+display.codes.join(', ')));
 if(r.url){const a=el('a','bso-alert-original','Ver comunicado oficial');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';detail.append(a);}
 if(onFocus&&r.spans?.length){const jump=el('button','text-btn bso-alert-focus','Ver trecho no mapa');jump.type='button';jump.onclick=()=>onFocus(r);detail.append(jump);}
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
export function trafficPopupContent(part){
 const data=trafficPopupSummary(part),box=el('div','bso-traffic-popup-card');
 const title=el('div','bso-traffic-popup-title'),swatch=el('i','bso-traffic-popup-swatch');
 swatch.style.backgroundColor=part.color;title.append(swatch,el('strong','',data.title));box.append(title);
 if(data.subtitle)box.append(el('div','bso-traffic-popup-subtitle',data.subtitle));
 if(data.detail)box.append(el('div','bso-traffic-popup-detail',data.detail));
 return box;
}
function section(title,rows,limit=5,key='',onFocus){
 const block=el('section','bso-alert-section');if(title)block.append(el('h3','bso-alert-section-title',title));
 for(const row of rows.slice(0,limit))block.append(rowView(row,onFocus));
 if(rows.length>limit){
  const more=el('details','bso-alert-more');more.dataset.alertId='more:'+key;
  more.append(el('summary','','Ver mais '+(rows.length-limit)));
  const list=el('div','bso-alert-list');for(const row of rows.slice(limit))list.append(rowView(row,onFocus));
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
const signature=rows=>JSON.stringify(rows.map(r=>[r.id,r.label,r.status,r.line,r.lines,r.description,r.point,r.distance==null?null:Math.round(r.distance/10),r.possibleImpact,r.windows,r.affectedDistance,r.stale,r.speed,r.delay,r.spans?.map(s=>[s.leg,s.edge,s.from,s.to,s.level])]));
export function installTraffic(http,live){
 const settings=document.getElementById('mobileSettings'),root=document.getElementById('explore');
 const connectionPanel=el('details','bso-connections'),connectionSummary=el('summary','','Conexões dos avisos');
 const indicator=el('p','bso-connection-row');indicator.setAttribute('role','status');
 const otherStatus=el('div','bso-source-status');connectionPanel.append(connectionSummary,indicator,otherStatus);
 const mapToggle=el('input');mapToggle.type='checkbox';mapToggle.checked=true;
 const mapLabel=el('label','bso-map-switch');mapLabel.append(mapToggle,el('span','','Destacar trânsito no itinerário'));connectionPanel.append(mapLabel);settings.append(connectionPanel);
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
 let map,leaflet,layer,trafficRenderer,showMap=true,context={},plan,state,areaRows=[],areaResult=null,areaKey='',trafficPending=null,trafficAt=0,areaSeq=0,previous='',isRefreshing=false;
 let storage;try{storage=window.localStorage;}catch{}
 const readState=createReadState(storage);
 const results=new Map(),pending=new Set(),registrations=new WeakMap(),gpsMonitor=createGpsMonitor();let gpsRows=[],gpsLine=null;
 const activePlan=()=>!!plan&&!!window.BSO_IS_ACTIVE_JOURNEY_MAP?.(plan)&&root.classList.contains('show-route');
 const emptyLegs=[];
 let routeMemo={};
 const routeLegs=()=>{
  if(!activePlan())return context.legs||emptyLegs;
  const progress=[state?.active,state?.phase,state?.legIndex,state?.last].join('/');
  if(routeMemo.plan!==plan||routeMemo.progress!==progress)routeMemo={plan,progress,legs:remaining(plan,state)};
  return routeMemo.legs;
 };
 const lineRefs=()=>activePlan()||routeLegs().length?routeLegs():context.lines||emptyLegs;
 const connection=autoConnect((key,legs)=>tomtom(http,key,legs),indicator);
 function officialRows(){const now=Date.now();return uniqueAlerts([...results.values()].flatMap(r=>r.rows||[]).filter(r=>r.official&&(!r.windows?.length||r.windows.some(w=>w.end>now))).map(r=>r.windows?.length?{...r,status:r.windows.some(w=>w.start<=now&&w.end>now)?'Em vigor':'Programado'}:r));}
 function roads(){const now=Date.now();return uniqueAlerts([...areaRows.filter(r=>!r.end||r.end>now),...(results.get('SPTrans trânsito')?.rows||[])]);}
 let dataVersion=0;const hitCache=new WeakMap();
 function hits(lines,legs=emptyLegs){
  const version=dataVersion+':'+Math.floor(Date.now()/30000),old=hitCache.get(legs);
  if(old?.version===version&&old.lines===lines)return old.rows;
  const rows=groupRouteAlerts([...officialHits(lines,officialRows()),...match(legs,roads()),...roadMentionHits(legs.flatMap(l=>l.stops||[]),officialRows())])
   .filter(r=>!/^Retorno ao trajeto normal/.test(alertPresentation(r).title));
  hitCache.set(legs,{version,lines,rows});return rows;
 }
 function relevant(){
  if(!activePlan()&&!context.lines?.length&&!context.legs?.length)return [];
  if(!activePlan()&&context.stop&&!context.legs?.length)return groupRouteAlerts(officialHits(lineRefs(),officialRows()));
  const rows=hits(lineRefs(),routeLegs());
  if(!activePlan()&&context.lines?.some(l=>l.id===gpsLine)){const possible=gpsRows.find(r=>r.end>Date.now());if(possible)return [...rows,{...possible,id:'gps-line:'+gpsLine,possibleImpact:true,description:'Possível desvio detectado pelo GPS de um veículo; impacto no itinerário não confirmado.'}];}
  return rows;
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
 let renderQueued=false,legend=null,drawn=new Map();
 function focusReport(row){
  const target=[...drawn.values()].find(m=>m.row.id===row.id);if(!target||!map)return;
  dialog.close();map.invalidateSize({pan:false});map.fitBounds(target.path.getBounds(),{padding:[40,40],maxZoom:17,animate:false});target.path.openPopup();
 }
 function render(){
  if(renderQueued)return;renderQueued=true;
  const schedule=typeof requestAnimationFrame==='function'?requestAnimationFrame:fn=>setTimeout(fn,0);
  schedule(()=>{renderQueued=false;renderNow();});
 }
 function renderNow(){
  const inTrip=activePlan(),rows=sortAlerts(relevant());
  const active=rows.filter(r=>isNotifiable(r)),unread=active.filter(readState.unread);
  badge.hidden=!unread.length;badge.textContent=String(unread.length);
  button.setAttribute('aria-label','Avisos'+(unread.length?' · '+countLabel(unread.length)+' não lidos':''));
  if(settings.open)statuses();
  function inline(container,visible){
   if(!container)return;
   const urgent=visible&&active.find(r=>alertStyle(r).rank<=1);
   container.hidden=!urgent;
   if(!urgent)return;
   setContent(container,signature([urgent]),()=>{
    const alert=alertPresentation(urgent),link=el('button','alert-jump');link.type='button';
    link.append(icon(alert.icon,'bso-alert-symbol'),el('span','',alert.title+(alert.subtitle?' · '+alert.subtitle:'')),icon('chevron','bso-alert-chevron'));
    link.onclick=()=>button.click();return [link];
   });
  }
  inline(tripPanel,inTrip);
  for(const node of document.querySelectorAll('[data-bso-alerts]')){
   const reg=registrations.get(node);if(!reg)continue;
   const list=hits(reg.lines,reg.legs).filter(r=>isNotifiable(r));
   node.hidden=!list.length;
   if(list.length){node.textContent=countLabel(list.length);node.title=list.map(r=>alertPresentation(r).title).join('\n');}else node.textContent='';
  }
  inline(document.getElementById('bso-line-alerts'),!inTrip&&!context.stop);
  if(map&&layer){
   const segments=showMap?trafficSegments(rows):[];
   const keys=new Set();
   for(const part of segments){
    const key=JSON.stringify([part.leg,part.row.id,part.color,part.points]);keys.add(key);
    if(drawn.has(key)){const entry=drawn.get(key);entry.row=part.row;entry.part=part;continue;}
    const path=leaflet.polyline(part.points,{pane:'bsoTraffic',renderer:trafficRenderer,color:part.color,weight:7,opacity:1,lineCap:'butt',lineJoin:'round',bubblingMouseEvents:false}).addTo(layer);
    path.bindPopup(()=>trafficPopupContent(drawn.get(key)?.part||part),{className:'bso-traffic-map-popup',minWidth:160,maxWidth:216,maxHeight:110,autoPan:true,autoPanPadding:[12,15],closeButton:true});
    drawn.set(key,{path,row:part.row,part});
   }
   for(const [key,entry] of drawn)if(!keys.has(key)){layer.removeLayer(entry.path);drawn.delete(key);}
   if(legend)legend.hidden=!segments.length;
   if(inTrip)window.BSO_UPDATE_JOURNEY_TRAFFIC?.(plan,segments);
  }
  if(!dialog.open)return;
  const hasScope=inTrip||!!context.lines?.length||!!context.legs?.length;
  const other=rows.filter(r=>!isNotifiable(r));
  const loading=!!(pending.size||trafficPending)&&!rows.length;
  const roadResult=results.get('SPTrans trânsito');
  const available=areaResult?.ok||roadResult?.ok;
  const partial=areaResult?.ok===false||roadResult?.ok===false||[...results.values()].some(r=>!r.ok||r.partial);
  const scopeTitle=inTrip?'No itinerário':context.stop?'Nas linhas do ponto':'Na linha';
  const empty=!hasScope?'Selecione uma linha ou itinerário para consultar os avisos.':loading?'Consultando trânsito…':!routeLegs().length&&!context.stop?'Traçado indisponível para consultar o trânsito.':!available?'Dados de trânsito indisponíveis':'Nenhuma ocorrência relevante no itinerário.';
  info.hidden=!hasScope||!partial;info.textContent='Consulta parcial · alguns dados podem estar indisponíveis.';
  setContent(body,scopeTitle+empty+String(showMap)+signature(active)+signature(other),()=>{
   const children=[];
   if(active.length)children.push(section(scopeTitle,active,5,'context',showMap?focusReport:undefined));
   else{const box=el('div','bso-alert-empty');box.append(icon(!hasScope||!available?'info':loading?'gps':'check','bso-empty-symbol'),el('strong','',empty));children.push(box);}
   if(other.length){const details=el('details','bso-alert-other');details.dataset.alertId='route-info';details.append(el('summary','','Informações do trajeto'),section('',other,3,'info',showMap?focusReport:undefined));children.push(details);}
   return children;
  });
  // Opening the bell acknowledges the active reports, not the citywide feed.
  if(unread.length){readState.mark(active);badge.hidden=true;badge.textContent='';button.setAttribute('aria-label','Avisos');}
 }
 window.BSO_ALERT_POPUP=rowView;
 window.BSO_TRAFFIC_STOP_POSITION=snapStopToRoute;
 window.BSO_TRAFFIC_STOP_COLOR=trafficColorAtStop;
 window.BSO_TRAFFIC_STOP_STYLE=journeyStopStyle;
 async function refreshOfficial(force=false){
  await Promise.all(Object.entries(connections).map(async([name,run])=>{
   if(pending.has(name))return;pending.add(name);render();
   try{const next=await run(force),old=results.get(name);
    if(!next.ok&&old?.rows?.length&&Date.now()-(old.lastSuccess||old.at)<2*TTL)results.set(name,{...next,lastSuccess:old.lastSuccess||old.at,rows:old.rows.map(r=>({...r,stale:true}))});
    else results.set(name,next.ok?{...next,lastSuccess:next.at}:next);
   }finally{dataVersion++;pending.delete(name);render();}
  }));
 }
 async function refreshArea(force=false){
  const area=trafficArea(null,routeLegs());if(!area){if(areaKey){areaSeq++;areaKey='';areaRows=[];areaResult=null;dataVersion++;render();}return;}
  if(area.key===areaKey&&(trafficPending||(!force&&Date.now()-trafficAt<(areaResult?.ok===false?TOMTOM_RETRY_MS:TTL))))return;
  const seq=++areaSeq,changed=areaKey!==area.key;areaKey=area.key;if(changed){areaRows=[];areaResult=null;dataVersion++;}trafficAt=Date.now();
  // No unbounded parallel network calls while panning: last requested area wins.
  if(trafficPending){await trafficPending.catch(()=>{});if(seq!==areaSeq)return;}
  const task=connection.report(area.legs);
  trafficPending=task;render();
  try{const rows=await task;if(seq===areaSeq){areaRows=rows;areaResult={ok:true,lastSuccess:Date.now()};}}
  catch{if(seq===areaSeq){const lastSuccess=areaResult?.lastSuccess;if(!lastSuccess||Date.now()-lastSuccess>2*TTL)areaRows=[];else areaRows=areaRows.map(r=>({...r,stale:true}));areaResult={ok:false,lastSuccess};}}
  finally{dataVersion++;if(trafficPending===task)trafficPending=null;render();}
 }
 async function refreshTomtom(force=false){
  // A connection probe is necessary even without a selected itinerary/map area.
  const hasRouteArea=!!trafficArea(null,routeLegs());
  await Promise.all([refreshArea(force),hasRouteArea?null:connection.recheck(force)]);
  render();
 }
 async function refresh(force=false){
  if(document.hidden)return;
  isRefreshing=true;
  try{await Promise.all([refreshOfficial(force),refreshTomtom(force)]);}finally{isRefreshing=false;render();}
 }
 let moveTimer;
 window.BSO_ALERT_ATTACH=(m,l)=>{
  if(map===m)return;map=m;leaflet=l;drawn.clear();
  const pane=m.getPane('bsoTraffic')||m.createPane('bsoTraffic',m.getPane('overlayPane')?.parentElement);pane.style.zIndex='405';
  trafficRenderer=l.svg({pane:'bsoTraffic',padding:.1});
  layer=l.layerGroup().addTo(m);
  const control=l.control({position:'bottomleft'});
  control.onAdd=()=>{legend=el('div','bso-traffic-legend');legend.hidden=true;
   for(const item of trafficLegend){const row=el('span','bso-traffic-legend-item'),swatch=el('i');swatch.style.backgroundColor=item.color;row.append(swatch,el('span','',item.label));legend.append(row);}
   l.DomEvent.disableClickPropagation(legend);return legend;};control.addTo(m);
  map.on('moveend',()=>{clearTimeout(moveTimer);moveTimer=setTimeout(()=>{refreshArea().catch(()=>{});render();},450);});refreshArea().catch(()=>{});render();
 };

 window.BSO_ALERT_CONTEXT=next=>{context=next||{};if(!context.lines?.some(l=>l.id===gpsLine))gpsRows=[];previous='';render();refreshArea().catch(()=>{});};
 window.BSO_ALERT_GPS=(line,paths,vehicles)=>{gpsLine=line.id;gpsRows=gpsMonitor(line,paths,vehicles);render();};
 let registrationTimer;
 window.BSO_ALERT_REGISTER=(node,lines=[],legs=[])=>{if(!node)return;node.dataset.bsoAlerts='true';registrations.set(node,{lines,legs});clearTimeout(registrationTimer);registrationTimer=setTimeout(render,0);};
 window.BSO_TRAFFIC_PLAN=next=>{if(plan!==next){const same=plan?.legs?.length===next?.legs?.length&&plan.legs.every((l,i)=>l.line===next.legs[i].line&&l.stops?.length===next.legs[i].stops?.length&&l.stops?.every((s,j)=>s.id===next.legs[i].stops[j].id&&s.lat===next.legs[i].stops[j].lat&&s.lon===next.legs[i].stops[j].lon));plan=next;if(!same){state=null;previous='';}tripPanel.dataset.alertSignature='';}render();refreshArea().catch(()=>{});};
 window.addEventListener('bso:trip-state',e=>{
  if(!plan||!window.BSO_IS_ACTIVE_JOURNEY_MAP?.(e.detail?.plan))return;
  state=e.detail.state;const key=[state?.active,state?.legIndex,state?.last,state?.phase].join('/');
  if(key!==previous){previous=key;render();refreshArea().catch(()=>{});}
 });
 close.onclick=()=>dialog.close();
 button.onclick=()=>{if(!dialog.open)dialog.showModal();render();refresh().catch(()=>{});};
 root.addEventListener('bso:pane',()=>{render();refreshArea().catch(()=>{});});
 mapToggle.onchange=()=>{showMap=mapToggle.checked;render();};
 new MutationObserver(()=>{if(settings.open){statuses();refresh().catch(()=>{});}}).observe(settings,{attributes:true,attributeFilter:['open']});
 window.addEventListener('online',()=>refresh(true).catch(()=>{}));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(()=>{});});
 setInterval(()=>{if(!document.hidden&&!isRefreshing)refresh().catch(()=>{});},TTL);
 setInterval(()=>{if(!document.hidden)refreshTomtom().catch(()=>{});},TOMTOM_RETRY_MS);
 // Run automatically even before any itinerary is selected; native HTTP bypasses WebView CORS.
 if(window.BSO_ALERT_MAP){const {map,leaflet}=window.BSO_ALERT_MAP;window.BSO_ALERT_ATTACH(map,leaflet);}else connection.start();
 window.dispatchEvent(new Event('bso:alerts-ready'));
 refresh().catch(()=>{});
}
