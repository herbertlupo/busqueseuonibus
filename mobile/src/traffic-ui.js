import {autoConnect} from './traffic-key.js';
import {remaining,match,incidents,unpack,speeds} from './traffic.js';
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
// One alert cache serves the map, line/stop cards, favorites and trip planner.
const TTL=300000;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const countLabel=n=>n+' '+(n===1?'aviso':'avisos');
const ptTime=n=>new Date(n).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'});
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
function rowView(r){
 const item=el('article','bso-alert-item');
 item.append(el('strong','',r.label));
 const tags=[r.source,r.status,r.line,r.lines?.join(', '),r.point?'Próximo · sentido incerto':'',r.distance!=null?Math.round(r.distance)+' m em linha reta':''].filter(Boolean);
 item.append(el('small','muted',tags.join(' · ')));
 if(r.description)item.append(el('p','',r.description));
 if(r.windows?.length){
  const format=t=>new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  item.append(el('small','muted',r.windows.map(w=>format(w.start)+' – '+format(w.end)).join(' · ')));
 }
 if(r.url){const a=el('a','','Comunicado original');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';item.append(a);}
 return item;
}
export function installTraffic(http,live){
 const settings=document.getElementById('mobileSettings'),root=document.getElementById('explore');
 const indicator=el('p','muted');indicator.setAttribute('role','status');settings.append(indicator);
 const otherStatus=el('div','bso-source-status');settings.append(otherStatus);
 const button=el('button','text-btn bso-alert-button','⚠ Avisos');button.type='button';
 const headerRight=document.querySelector('.header-right');if(headerRight)headerRight.insertBefore(button,headerRight.querySelector('.settings-gear'));else document.querySelector('.quick')?.append(button);
 button.title='Avisos de mobilidade';button.setAttribute('aria-label','Avisos de mobilidade');
 const dialog=el('dialog','settings-dialog bso-alert-dialog');dialog.setAttribute('aria-label','Avisos de mobilidade');
 const header=el('div','bso-alert-heading'),title=el('h2','','Avisos de mobilidade'),close=el('button','icon-btn','×');close.type='button';close.setAttribute('aria-label','Fechar avisos');header.append(title,close);
 const filters=el('div','bso-alert-filters'),scope=el('select','appearance-select');
 scope.setAttribute('aria-label','Filtrar avisos');
 for(const [v,t] of [['context','Minha linha / viagem'],['near','Área do mapa'],['official','Comunicados oficiais'],['status','Conexões']]){const opt=el('option','',t);opt.value=v;scope.append(opt);}
 const update=el('button','btn ghost small','Atualizar');update.type='button';filters.append(scope,update);
 const mapToggle=el('button','btn ghost small','Ocultar avisos no mapa');mapToggle.type='button';mapToggle.setAttribute('aria-pressed','true');
 const info=el('p','muted');info.setAttribute('role','status');
 const body=el('div','bso-alert-list');dialog.append(header,filters,mapToggle,info,body);document.body.append(dialog);
 const tripPanel=el('details','bso-alert-inline'),tripSummary=el('summary',''),tripBody=el('div','');tripPanel.append(tripSummary,tripBody);document.querySelector('.smart-journey')?.append(tripPanel);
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
 function relevant(){return hits(lineRefs(),routeLegs()).concat(!activePlan()&&context.position?nearAlerts(roads(),context.position,350).map(r=>({...r,point:true})):[],!activePlan()&&context.lines?.some(l=>l.id===gpsLine)?gpsRows.filter(r=>r.end>Date.now()):[],!activePlan()&&context.stop?roadMentionHits([context.stop],officialRows()):[]);}
 function statuses(container,includeTomTom=false){
  container.replaceChildren();
  if(includeTomTom)container.append(el('p','',indicator.textContent));
  for(const name of Object.keys(connections)){
   const r=results.get(name),text=pending.has(name)?'Consultando…':!r?'Aguardando consulta':r.ok?(r.partial?'Conectada · cobertura parcial':'Conectada')+' · '+ptTime(r.at):'Desconectada · '+r.reason;
   container.append(el('p','muted',name+' · '+text));
  }
 }
 function render(){
  const rows=uniqueAlerts(relevant()),near=nearAlerts(roads(),center(),2500);
  const total=rows.length||near.length;
  button.textContent='⚠'+(total?' '+total:'');button.setAttribute('aria-label','Avisos de mobilidade'+(total?' · '+countLabel(total):''));
  statuses(otherStatus);
  if(activePlan()){
   tripSummary.textContent=rows.length?'Avisos · '+countLabel(rows.length):pending.size||trafficPending?'Avisos · consultando…':'Avisos · nenhum identificado';
   tripBody.replaceChildren(...rows.map(rowView));
   if(!rows.length)tripBody.append(el('p','muted','Nenhum aviso identificado nas fontes disponíveis. Confira as conexões na central.'));
   window.BSO_MARK_TRAFFIC?.(plan,rows.filter(r=>valid(r.at)));
  }
  for(const node of document.querySelectorAll('[data-bso-alerts]')){
   const reg=registrations.get(node);if(!reg)continue;
   const list=uniqueAlerts([...hits(reg.lines,reg.legs),...(reg.position?nearAlerts(roads(),reg.position,350):[])]);
   node.hidden=!list.length;node.replaceChildren();
   if(list.length){node.textContent='⚠ '+countLabel(list.length);node.title=list.map(r=>r.label).join('\n');}
  }
  for(const id of ['bso-line-alerts','bso-stop-alerts']){const routeBox=document.getElementById(id);if(routeBox){routeBox.hidden=activePlan()||!rows.length;routeBox.replaceChildren(...rows.map(rowView));}}
  if(map&&layer){
   layer.clearLayers();
   if(showMap&&!activePlan()&&map.getZoom()>=13){
    const b=map.getBounds();
    for(const r of roads().concat(gpsRows.filter(r=>r.end>Date.now()&&context.lines?.some(l=>l.id===gpsLine))).filter(r=>r.points?.some(p=>b.contains(p))).slice(0,60)){
     const p=r.points.find(p=>b.contains(p));if(!valid(p))continue;
     const marker=leaflet.circleMarker(p,{radius:6,color:'#fff',weight:2,fillColor:'#b45309',fillOpacity:.95}).addTo(layer);
     marker.bindPopup(rowView(r));
    }
   }
  }
  if(!dialog.open)return;
  let display;
  if(scope.value==='status'){info.textContent='Conexão automática, sem configuração.';statuses(body,true);return;}
  if(scope.value==='context')display=rows;
  else if(scope.value==='near')display=near;
  else display=officialRows();
  body.replaceChildren(...display.slice(0,100).map(rowView));
  const failed=[...results.values()].filter(r=>!r.ok||r.partial).length+(areaResult&&!areaResult.ok?1:0);
  info.textContent=(pending.size||trafficPending?'Consultando fontes… ': '')+(display.length?countLabel(display.length)+(display.length>100?' · primeiros 100 exibidos':''):'Nenhum aviso identificado')+(failed?' · fontes parciais ou indisponíveis':'')+(scope.value==='near'?' · até 2,5 km do centro do mapa':'');
  if(scope.value==='official')info.textContent+=' · vigência conforme comunicado; nem todo aviso está ativo.';
 }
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
  isRefreshing=true;update.disabled=true;
  try{await Promise.all([refreshOfficial(force),refreshArea(force)]);}finally{isRefreshing=false;update.disabled=false;render();}
 }
 let moveTimer;
 window.BSO_ALERT_ATTACH=(m,l)=>{if(map===m)return;map=m;leaflet=l;layer=l.layerGroup().addTo(m);map.on('moveend',()=>{clearTimeout(moveTimer);moveTimer=setTimeout(()=>{refreshArea().catch(()=>{});render();},450);});refreshArea().catch(()=>{});};
 window.BSO_ALERT_CONTEXT=next=>{context=next||{};if(!context.lines?.some(l=>l.id===gpsLine))gpsRows=[];previous='';render();refreshArea().catch(()=>{});};
 window.BSO_ALERT_GPS=(line,paths,vehicles)=>{gpsLine=line.id;gpsRows=gpsMonitor(line,paths,vehicles);render();};
 let registrationTimer;
 window.BSO_ALERT_REGISTER=(node,lines=[],legs=[],position=null)=>{if(!node)return;node.dataset.bsoAlerts='true';registrations.set(node,{lines,legs,position});clearTimeout(registrationTimer);registrationTimer=setTimeout(render,0);};
 window.BSO_TRAFFIC_PLAN=next=>{if(plan!==next){plan=next;state=null;previous='';tripPanel.open=false;}render();refreshArea().catch(()=>{});};
 window.addEventListener('bso:trip-state',e=>{
  if(!plan||!window.BSO_IS_ACTIVE_JOURNEY_MAP?.(e.detail?.plan))return;
  state=e.detail.state;const key=[state?.active,state?.legIndex,state?.last,state?.phase].join('/');
  if(key!==previous){previous=key;render();refreshArea().catch(()=>{});}
 });
 close.onclick=()=>dialog.close();
 button.onclick=()=>{scope.value=lineRefs().length?'context':'near';if(!dialog.open)dialog.showModal();render();refresh().catch(()=>{});};
 scope.onchange=render;
 root.addEventListener('bso:pane',()=>{render();refreshArea().catch(()=>{});});
 mapToggle.onclick=()=>{showMap=!showMap;mapToggle.textContent=showMap?'Ocultar avisos no mapa':'Mostrar avisos no mapa';mapToggle.setAttribute('aria-pressed',String(showMap));render();};
 update.onclick=()=>refresh(true).catch(()=>{});
 new MutationObserver(()=>{if(settings.open){statuses(otherStatus);if(!areaResult&&!trafficPending)connection.recheck();refresh().catch(()=>{});}}).observe(settings,{attributes:true,attributeFilter:['open']});
 window.addEventListener('online',()=>refresh(true).catch(()=>{}));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(()=>{});});
 setInterval(()=>{if(!document.hidden&&!isRefreshing)refresh().catch(()=>{});},TTL);
 // Run automatically even before any itinerary is selected; native HTTP bypasses WebView CORS.
 if(window.BSO_ALERT_MAP){const {map,leaflet}=window.BSO_ALERT_MAP;window.BSO_ALERT_ATTACH(map,leaflet);}else connection.start();
 window.dispatchEvent(new Event('bso:alerts-ready'));
 refresh().catch(()=>{});
}
