import {CapacitorHttp,Capacitor} from '@capacitor/core';
import {Browser} from '@capacitor/browser';
import {LiveUpdate} from '@capawesome/capacitor-live-update';
import {REPO,RELEASE_BASE,validateManifest,verifyManifest} from './update-policy.js';
const el=id=>document.getElementById(id);
export async function startUpdater({loadCatalog}){
 const build=await fetch('./update-build.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Build inválido');return r.json();});
 // Confirm that core scripts, local catalog and essential DOM loaded before accepting a bundle.
 const catalog=await loadCatalog();
 if(!window.BSO_MOBILE||!window.L||typeof window.freshness!=='function'||!el('searchHome')?.onsubmit||!catalog?.lines||!catalog?.stops)throw Error('Inicialização incompleta');
 const ready=await LiveUpdate.ready();
 el('updateVersion').textContent='Versão '+build.version;
 let busy=false,available=null;
 const status=msg=>{el('updateStatus').textContent=msg;};
 function banner(msg){el('updateBannerText').textContent=msg;el('updateBanner').hidden=false;}
 function hide(){el('updateBanner').hidden=true;el('applyUpdate').hidden=true;available=null;}
 if(ready.rollback)status('Atualização anterior revertida; versão original restaurada.');
 el('openUpdate').onclick=()=>{el('updateBanner').hidden=true;window.BSO_MOBILE.settings();};
 async function check(manual=false){
  if(busy)return;
  if(!build.publicKey){if(manual)status('Atualizações assinadas ainda não configuradas. Instale o APK definitivo.');return;}
  busy=true;if(manual)status('Verificando GitHub…');
  try{
   const release=await CapacitorHttp.get({url:'https://api.github.com/repos/'+REPO+'/releases/latest',headers:{Accept:'application/vnd.github+json'},connectTimeout:10000,readTimeout:15000});
   if(release.status===404){if(manual)status('Nenhuma versão publicada.');return;}
   if(release.status!==200)throw Error('GitHub indisponível');
   const data=typeof release.data==='string'?JSON.parse(release.data):release.data;
   if(!/^bso-mobile-[0-9]+$/.test(data.tag_name))throw Error('Canal indisponível');
   const manifest=await CapacitorHttp.get({url:RELEASE_BASE+data.tag_name+'/update.json',connectTimeout:10000,readTimeout:15000});
   if(manifest.status!==200)throw Error('Manifesto indisponível');
   const m=await verifyManifest(typeof manifest.data==='string'?JSON.parse(manifest.data):manifest.data,build.publicKey);
   if(m.tag!==data.tag_name)throw Error('Versão divergente');
   const kind=validateManifest(m,build);
   if(kind==='current'){hide();if(manual)status('Você está na versão mais recente.');return;}
   const id=m.tag;
   if(kind==='ota'&&(await LiveUpdate.getBlockedBundles()).bundleIds.includes(id)){hide();status('Esta atualização foi bloqueada após uma falha. Aguarde uma versão corrigida.');return;}
   available={m,kind};
   el('applyUpdate').hidden=false;el('applyUpdate').textContent=kind==='ota'?'Atualizar agora':Capacitor.getPlatform()==='android'?'Baixar novo APK':'Ver instruções iOS';
   status(kind==='ota'?'Versão '+m.version+' disponível.':'Nova versão nativa '+m.version+' disponível.');
   if(!manual)banner('Nova versão '+m.version+' disponível');
  }catch{if(manual)status('Não foi possível verificar a atualização assinada. Tente novamente.');}
  finally{busy=false;}
 }
 el('checkUpdate').onclick=()=>check(true);
 el('applyUpdate').onclick=async()=>{
  if(!available||busy)return;busy=true;el('applyUpdate').disabled=true;
  const {m,kind}=available;
  try{
   if(kind==='native'){
    if(Capacitor.getPlatform()==='android')await Browser.open({url:RELEASE_BASE+m.tag+'/busqueseuonibus.apk'});
    else status('Esta versão exige um novo IPA compilado e assinado. As atualizações web compatíveis continuam disponíveis.');
    return;
   }
   status('Baixando atualização…');
   const id=m.tag;
   const existing=(await LiveUpdate.getDownloadedBundles()).bundleIds;
   if(!existing.includes(id))await LiveUpdate.downloadBundle({bundleId:id,url:RELEASE_BASE+id+'/web-bundle.zip',checksum:m.sha256,artifactType:'zip'});
   await LiveUpdate.setNextBundle({bundleId:id});
   status('Atualização pronta. Reiniciando…');
   await LiveUpdate.reload();
  }catch{status('Falha ao atualizar. A versão atual foi mantida.');}
  finally{busy=false;el('applyUpdate').disabled=false;}
 };
 await check();
 let last=Date.now();
 setInterval(()=>{if(document.visibilityState==='visible'){last=Date.now();check();}},300000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-last>60000){last=Date.now();check();}});
}
