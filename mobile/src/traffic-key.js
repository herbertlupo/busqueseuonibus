// Fixed application credential, like the other provider configurations.
// This project has a public repository: only use a dedicated, limited API key.
export const DEFAULT_TOMTOM_KEY = 'ZYxkPmRTSiOzhCNfA2kgjDoe76mI2JfB';
const probe=[{points:[[-23.56,-46.66],[-23.55,-46.65]]}];
export function reason(e){
 const s=e?.status;
 if(s===400)return 'consulta inválida (400)';
 if(s===401)return 'chave recusada (401)';
 if(s===403)return 'acesso negado à API de incidentes (403)';
 if(s===406)return 'idioma ou formato da consulta não aceito (406)';
 if(s===429)return 'limite de consultas atingido (429)';
 if(s>=500)return 'serviço indisponível ('+s+')';
 if(s>0)return 'consulta recusada ('+s+')';
 if(e?.invalid)return 'resposta inválida da TomTom';
 if(e?.message==='Área muito grande')return 'área do trajeto muito grande';
 return 'sem resposta da TomTom. Verifique a conexão';
}
export const TOMTOM_RETRY_MS=30000;
const HEALTHY_INTERVAL=300000;
const temporary=e=>e?.status===429||e?.status>=500||!e?.status&&!e?.invalid;
function retryAfter(e,now){
 const value=String(e?.retryAfter??'').trim();
 if(/^\d+$/.test(value))return Math.max(TOMTOM_RETRY_MS,Number(value)*1000);
 const date=Date.parse(value);
 return Number.isFinite(date)&&date>now?Math.max(TOMTOM_RETRY_MS,date-now):HEALTHY_INTERVAL;
}
export function autoConnect(validate,indicator,now=()=>Date.now()){
 let seq=0,checked=null,pending=0,success=null,lastError=null,blockedUntil=0,blockedError=null;
 const display=msg=>{indicator.textContent='TomTom · '+msg;};
 const report=async legs=>{
  if(now()<blockedUntil)throw blockedError;
  const id=++seq;checked=now();pending++;
  // Normal refreshes must not make an already working connection flicker.
  if(success===null||lastError)display('Conectando…');
  try{
   const rows=await validate(DEFAULT_TOMTOM_KEY,legs);
   if(id===seq){
    success=now();lastError=null;
    display(now()<blockedUntil?'Instável · '+reason(blockedError):'Conectada');
   }
   return rows;
  }catch(e){
   if(e?.status===429||[400,401,403,406].includes(e?.status)){
    // Respect server rate limits even when the user moves the map or forces a refresh.
    const until=now()+(e.status===429?retryAfter(e,now()):HEALTHY_INTERVAL);
    if(until>blockedUntil){blockedUntil=until;blockedError=e;}
   }
   if(id===seq){
    lastError=e;
    display((success!==null&&temporary(e)?'Instável · ':'Desconectada · ')+reason(e));
   }
   throw e;
  }finally{pending--;}
 };
 const check=()=>report(probe).catch(()=>{});
 const recheck=(force=false)=>{
  const interval=lastError&&temporary(lastError)?TOMTOM_RETRY_MS:HEALTHY_INTERVAL;
  if(!pending&&now()>=blockedUntil&&(force||checked===null||now()-checked>=interval))return check();
 };
 display('Conectando…');
 return {start:()=>recheck(true),report,recheck};
}
