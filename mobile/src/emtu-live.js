// Anonymous read-only GPS source used by the EMTU public map.
// No captured credentials, cookies, or spoofed browser headers.
import {canonicalPrefix} from './vehicle-identity.js';
export const EMTU_URL='https://rest-emtu.noxxonsat.com.br/rest/lineDetails';
export const EMTU_POLL_MS=30000;
export function normalizeEmtu(root,code,now=Date.now()){
 const matches=Array.isArray(root?.linhas)?root.linhas.filter(l=>l?.codigo===code):[];
 if(matches.length!==1||!Array.isArray(matches[0].veiculos)||!Array.isArray(matches[0].rotas))return null;
 const line=matches[0],routes=new Set(line.rotas.map(r=>r?.id).filter(Number.isSafeInteger));
 const seen=new Map();
 for(const v of line.veiculos){
  if(!v||v.codigoLinha!==code||typeof v.prefixo!=='string'||!v.prefixo.trim()||!['ida','volta','circular'].includes(v.sentidoLinha)||!routes.has(v.idRota))continue;
  const {latitude:lat,longitude:lng,dataUltimaTransmissao:stamp}=v;
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180||(!lat&&!lng)||!Number.isSafeInteger(stamp)||stamp<=0||stamp>now||now-stamp>300000||v.alertaNaoTransmitiuCiclo===true)continue;
  const item={prefixo:canonicalPrefix(v.prefixo),sentido:v.sentidoLinha,lat,lng,idade_s:(now-stamp)/1000,...(['sim','nao','não'].includes(String(v.acessibilidade).toLowerCase())?{accessible:String(v.acessibilidade).toLowerCase()==='sim'}:{}),...(typeof v.dentroRota==='boolean'?{insideRoute:v.dentroRota}:{}),routeId:v.idRota};
  const key=item.prefixo;
  if(!seen.has(key)||seen.get(key).idade_s>item.idade_s)seen.set(key,item);
 }
 // An empty or entirely stale snapshot does not displace the existing provider.
 if(![...seen.values()].some(v=>v.idade_s<=90))return null;
 return {provider:'EMTU_NOXXONSAT',atualizado_em:new Date(now).toISOString(),linhas:[{codigo:code,disponivel:true,onibus:[...seen.values()]}]};
}
export function makeEmtuPrimary(http,now=()=>Date.now(),headers={Accept:'application/json'}){
 const cache=new Map(),pending=new Map();let blocked=false,cooldown=0;
 return async function fetchEmtu(code){
  if(blocked||now()<cooldown||typeof code!=='string'||!/^\d{1,5}[A-Z0-9]*$/i.test(code))return null;
  const old=cache.get(code);if(old&&now()-old.at<EMTU_POLL_MS)return old.root;
  if(pending.has(code))return pending.get(code);
  const work=(async()=>{
   let root=null;
   try{
    const url=new URL(EMTU_URL);url.searchParams.set('linha',code);
    const r=await http.request({url:url.href,method:'GET',headers,connectTimeout:6000,readTimeout:8000});
    if([401,403].includes(r.status))blocked=true;
    if(r.status===429)cooldown=now()+300000;
    if(r.status===200)root=normalizeEmtu(typeof r.data==='string'?JSON.parse(r.data):r.data,code,now());
   }catch{}
   cache.set(code,{at:now(),root});while(cache.size>64)cache.delete(cache.keys().next().value);
   return root;
  })();
  pending.set(code,work);try{return await work;}finally{if(pending.get(code)===work)pending.delete(code);}
 };
}
