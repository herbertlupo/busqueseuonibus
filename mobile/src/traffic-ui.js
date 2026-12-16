import {autoConnect} from './traffic-key.js';
import {remaining,match,incidents,unpack,speeds} from './traffic.js';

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
export function installTraffic(http,live,preferences){
 const settings=document.getElementById('mobileSettings');
 const indicator=document.createElement('button');
 indicator.type='button';indicator.className='btn ghost full';
 indicator.setAttribute('aria-live','polite');
 indicator.style.cssText='height:auto;white-space:normal;margin-top:10px';
 settings.append(indicator);
 const panel=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('div');
 panel.style.cssText='font-size:14px;line-height:1.45;overflow-wrap:anywhere';
 panel.append(summary,body);
 document.querySelector('.smart-journey').append(panel);
 let plan,state,version=0,items=[],sources=[],last=0,previous='';
 function render(){
  const legs=remaining(plan,state),hits=match(legs,items);
  summary.textContent=!legs.length?'Trânsito · sem trechos restantes':hits.length?'Trânsito · '+hits.length+(hits.length===1?' aviso':' avisos'):
    sources.some(s=>s.ok)?'Trânsito · sem avisos nas fontes disponíveis':'Trânsito indisponível';
  body.replaceChildren();
  for(const h of hits){
   const p=document.createElement('p');
   p.textContent=h.line+' · '+h.label+(h.point?' (próximo, sentido incerto)':'')+' — '+h.source;
   body.append(p);
  }
  const info=document.createElement('small');
  info.textContent=sources.map(s=>s.name+(s.ok?'':' indisponível')).join(' · ')+' · Consulta às '+new Date(last).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})+'. Impacto no ônibus não confirmado.';
  body.append(info);
  window.BSO_MARK_TRAFFIC?.(plan,hits);
 }
 async function refresh(){
  if(!plan||document.hidden||!window.BSO_IS_ACTIVE_JOURNEY_MAP?.(plan)||!document.getElementById('explore').classList.contains('show-route'))return;
  const legs=remaining(plan,state),seq=++version;
  last=Date.now();items=[];sources=[];
  window.BSO_MARK_TRAFFIC?.(plan,[]);
  body.replaceChildren();summary.textContent='Consultando trânsito…';
  if(!legs.length){render();return;}
  const jobs=[['SPTrans',async()=>speeds(await unpack(await live.kmz()))]];
  if(connection.enabled())jobs.push(['TomTom',()=>connection.report(legs)]);
  await Promise.all(jobs.map(async ([name,run])=>{
   let data;try{data=await run();}catch{data=null;}
   if(seq!==version)return;
   sources.push({name,ok:!!data});if(data)items.push(...data);
   render();
  }));
 }
 function check(){if(Date.now()-last>=300000)refresh().catch(()=>{summary.textContent='Trânsito indisponível';});}
 const connection=autoConnect(preferences,(key,legs)=>tomtom(http,key,legs),()=>{
  if(!plan||document.hidden||!window.BSO_IS_ACTIVE_JOURNEY_MAP?.(plan)||!document.getElementById('explore').classList.contains('show-route'))return false;
  last=0;check();return true;
 },indicator);
 connection.start();
 new MutationObserver(()=>{if(settings.open)connection.recheck();}).observe(settings,{attributes:true,attributeFilter:['open']});
 window.addEventListener('online',()=>{last=0;check();if(!plan)connection.recheck();});
 document.addEventListener('visibilitychange',check);
 setInterval(check,15000);
 window.BSO_TRAFFIC_PLAN=next=>{
  if(plan!==next){plan=next;state=null;previous='';last=0;version++;panel.open=false;}
  if(last&&sources.length&&Date.now()-last<300000)render();else check();
 };
 window.addEventListener('bso:trip-state',e=>{
  if(!plan||!window.BSO_IS_ACTIVE_JOURNEY_MAP?.(e.detail?.plan))return;
  state=e.detail.state;
  const key=[state?.active,state?.legIndex,state?.last,state?.phase].join('/');
  if(previous!==key){previous=key;if(sources.length)render();}
 });
}
