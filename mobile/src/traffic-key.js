const sealed='zesYzduuYh5/vfgWuhCmd2Pi4S+bgbPAHlGy3DP1clsN6WHiWltyKPbXNdr2RFQK9u60iT67qCxd1Y7s';
const slot='bso.traffic.activation.v1';
const probe=[{points:[[-23.56,-46.66],[-23.55,-46.65]]}];
export async function unlock(code){
 const bytes=Uint8Array.from(atob(sealed),x=>x.charCodeAt(0));
 const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code.trim()));
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
 return new TextDecoder().decode(plain);
}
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
export function autoConnect(preferences,validate,changed,indicator){
 let key='',seq=0,checked=0;
 const display=(msg)=>{indicator.textContent='TomTom · '+msg;};
 const off=msg=>display('Desconectada · '+msg);
 const report=async legs=>{
  const id=++seq;checked=Date.now();
  display('Conectando…');
  try{
   const rows=await validate(key,legs);
   if(id===seq)display('Conectada');
   return rows;
  }catch(e){if(id===seq)off(reason(e));throw e;}
 };
 const check=()=>report(probe).catch(()=>{});
 const connect=async code=>{
  indicator.disabled=true;
  try{
   if(code){
    let candidate;
    try{candidate=await unlock(code);}catch{off('ativação inválida. Toque para tentar novamente');return;}
    await preferences.set({key:slot,value:code.trim()});
    key=candidate;
   }else{
    const saved=(await preferences.get({key:slot})).value;
    if(saved)key=await unlock(saved);
    else key=(await preferences.get({key:'bso.tomtom.incidents.v1'})).value||'';
   }
   if(!key){off('toque para ativar neste aparelho');return;}
   if(!changed())await check();
  }catch{off('falha na configuração local');}
  finally{indicator.disabled=false;}
 };
 indicator.onclick=()=>{
  if(key)return check();
  const code=window.prompt('Código de ativação pessoal');
  if(code?.trim())return connect(code);
 };
 display('Conectando…');
 return {start:()=>connect(),enabled:()=>!!key,report,recheck:()=>{if(key&&Date.now()-checked>300000)return check();}};
}
