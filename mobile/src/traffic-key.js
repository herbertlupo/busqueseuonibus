// Fixed application credential, like the other provider configurations.
// This project has a public repository: only use a dedicated, limited API key.
export const DEFAULT_TOMTOM_KEY = 'ZYxkPmRTSiOzhCNfA2kgjDoe76mI2JfB';
const probe=[{points:[[-23.56,-46.66],[-23.55,-46.65]]}];
export function reason(e){
 const s=e?.status;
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
export function autoConnect(validate,indicator,now=()=>Date.now()){
 let seq=0,checked=0,pending=false;
 const display=msg=>{indicator.textContent='TomTom · '+msg;};
 const report=async legs=>{
  const id=++seq;checked=now();pending=true;
  display('Conectando…');
  try{
   const rows=await validate(DEFAULT_TOMTOM_KEY,legs);
   if(id===seq)display('Conectada');
   return rows;
  }catch(e){
   if(id===seq)display('Desconectada · '+reason(e));
   throw e;
  }finally{
   if(id===seq)pending=false;
  }
 };
 const check=()=>report(probe).catch(()=>{});
 display('Conectando…');
 return {start:check,report,recheck:(force=false)=>{
  if(!pending&&(force||now()-checked>=300000))return check();
 }};
}
