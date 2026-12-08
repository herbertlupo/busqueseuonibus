import {CapacitorHttp,Capacitor} from '@capacitor/core';
import {Browser} from '@capacitor/browser';
import {LiveUpdate} from '@capawesome/capacitor-live-update';
import {REPO,RELEASE_BASE,validateManifest,verifyManifest,latestIosTag} from './update-policy.js';
import {downloadProgress} from './update-progress.js';
import {lockSettings} from './update-ui.js';
import {nativeTripActive} from './trip-tracking.js';
const el=id=>document.getElementById(id);
export async function startUpdater({loadCatalog}){
 const build=await fetch('./update-build.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Build inválido');return r.json();});
 const catalog=await loadCatalog();
 if(!window.BSO_MOBILE||!window.L||typeof window.freshness!=='function'||!el('searchHome')?.onsubmit||!catalog?.lines||!catalog?.stops)throw Error('Inicialização incompleta');
 const ios=Capacitor.getPlatform()==='ios';
 if(ios&&build.platform!=='ios')throw Error('Build iOS inválido');
 el('updateVersion').textContent='Versão '+build.version;
 let busy=false,available=null,installing=false,lastCheck=0,nextCheck=0,promptedTag=null;
 const prompt=el('updatePrompt'),promptApply=el('promptApply'),promptLater=el('promptLater');
 let promptChecking=false;
 const tripVisible=()=>document.body.classList.contains('bso-trip-active');
 async function showPrompt(force=false){
  if(!available||installing||promptChecking||tripVisible()||document.visibilityState==='hidden'||prompt.open)return;
  if(!force&&promptedTag===available.m.tag)return;
  promptChecking=true;
  try{
   if(await nativeTripActive()||tripVisible()||!available||installing||document.visibilityState==='hidden'||prompt.open||document.querySelector('dialog[open]'))return;
   promptedTag=available.m.tag;prompt.showModal();
  }finally{promptChecking=false;}
 }
 window.addEventListener('bso:trip-active',e=>{
  if(e.detail?.active){if(prompt.open&&!installing)prompt.close();}
  else if(available&&!installing)showPrompt();
 });
 promptLater.onclick=()=>{if(!busy)prompt.close();};
 prompt.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 document.querySelectorAll('dialog').forEach(d=>{if(d!==prompt)d.addEventListener('close',()=>showPrompt());});
 const progress=el('updateProgress'),bar=el('updateProgressBar'),amount=el('updateProgressAmount'),stage=el('updateProgressStage');
 const showProgress=(label,percent=null,detail='')=>{progress.hidden=false;el('promptProgress').hidden=false;stage.textContent=label;amount.textContent=detail;el('promptStage').textContent=label;el('promptAmount').textContent=detail;for(const p of [bar,el('promptBar')]){if(percent===null)p.removeAttribute('value');else p.value=percent;}};
 el('mobileSettings').addEventListener('cancel',e=>{if(installing)e.preventDefault();});
 const status=msg=>{el('updateStatus').textContent=msg;el('promptStatus').textContent=msg;};
 function banner(msg){el('updateBannerText').textContent=msg;el('updateBanner').hidden=false;}
 function hide(){el('updateBanner').hidden=true;el('applyUpdate').hidden=true;available=null;promptedTag=null;if(prompt.open)prompt.close();}
 el('openUpdate').onclick=()=>showPrompt(true);
 async function check(manual=false){
  if(busy)return;
  if(!build.publicKey){if(manual)status('Atualizações assinadas ainda não configuradas. Instale a versão definitiva.');return;}
  busy=true;lastCheck=Date.now();nextCheck=lastCheck+60000;if(manual){progress.hidden=true;status('Verificando GitHub…');}
  try{
   let tag;
   if(ios){
    const releases=[];
    for(let page=1;page<=5;page++){
     const r=await CapacitorHttp.get({url:'https://api.github.com/repos/'+REPO+'/releases?per_page=100&page='+page,headers:{Accept:'application/vnd.github+json'},connectTimeout:10000,readTimeout:15000});
     if(r.status!==200)throw Error('GitHub indisponível');
     const rows=typeof r.data==='string'?JSON.parse(r.data):r.data;
     if(!Array.isArray(rows))throw Error('Lista inválida');
     releases.push(...rows);if(rows.length<100)break;
    }
    tag=latestIosTag(releases);
    if(!tag){if(manual)status('Nenhuma versão iOS publicada.');return;}
   }else{
    const release=await CapacitorHttp.get({url:'https://api.github.com/repos/'+REPO+'/releases/latest',headers:{Accept:'application/vnd.github+json'},connectTimeout:10000,readTimeout:15000});
    if(release.status===404){if(manual)status('Nenhuma versão publicada.');return;}
    if(release.status!==200)throw Error('GitHub indisponível');
    const data=typeof release.data==='string'?JSON.parse(release.data):release.data;
    tag=data.tag_name;
    if(!/^bso-mobile-[0-9]+$/.test(tag))throw Error('Canal indisponível');
   }
   const manifest=await CapacitorHttp.get({url:RELEASE_BASE+tag+'/update.json',connectTimeout:10000,readTimeout:15000});
   if(manifest.status!==200)throw Error('Manifesto indisponível');
   const m=await verifyManifest(typeof manifest.data==='string'?JSON.parse(manifest.data):manifest.data,build.publicKey);
   if(m.tag!==tag)throw Error('Versão divergente');
   const kind=validateManifest(m,build);
   if(kind==='current'){hide();if(manual)status('Você está na versão mais recente.');return;}
   const id=m.tag;
   if(kind==='ota'&&(await LiveUpdate.getBlockedBundles()).bundleIds.includes(id)){hide();status('Esta atualização foi bloqueada após uma falha. Aguarde uma versão corrigida.');return;}
   available={m,kind};
   el('applyUpdate').hidden=false;el('applyUpdate').textContent=kind==='ota'?'Atualizar agora':Capacitor.getPlatform()==='android'?'Baixar novo APK':'Baixar novo IPA';
   status(kind==='ota'?'Nova atualização disponível.':'Nova atualização do aplicativo disponível.');
   banner('Nova atualização disponível');
   el('promptVersion').textContent='Versão '+m.version;
   promptApply.textContent=el('applyUpdate').textContent;
   showPrompt();
  }catch{nextCheck=Date.now()+60000;if(manual)status('Não foi possível verificar a atualização assinada. Tente novamente.');}
  finally{busy=false;}
 }
 el('checkUpdate').onclick=()=>check(true);
 const applyUpdate=async()=>{
  if(!available||busy)return;busy=true;el('applyUpdate').disabled=true;promptApply.disabled=true;promptLater.disabled=true;
  const {m,kind}=available;
  let listener,unlockSettings;
  try{
   if(tripVisible()||await nativeTripActive()){status('Encerre a viagem antes de atualizar o aplicativo.');if(prompt.open)prompt.close();return;}
   if(kind==='native'){
    if(Capacitor.getPlatform()==='android')await Browser.open({url:RELEASE_BASE+m.tag+'/busqueseuonibus.apk'});
    else {status('Importe o novo IPA no SideStore e renove a assinatura com a mesma conta Apple.');await Browser.open({url:RELEASE_BASE+m.tag+'/busqueseuonibus.ipa'});}
    return;
   }
   installing=true;unlockSettings=lockSettings(el('mobileSettings'));
   status('Atualizando aplicativo…');showProgress('Preparando download…');
   const id=m.tag;
   const existing=(await LiveUpdate.getDownloadedBundles()).bundleIds;
   if(!existing.includes(id)){
    try{listener=await LiveUpdate.addListener('downloadBundleProgress',event=>{
     if(event.bundleId!==id)return;
     const p=downloadProgress(event);
     showProgress(p.percent===100?'Validando pacote…':'Baixando atualização…',p.percent,p.label);
    });}catch{}
    await LiveUpdate.downloadBundle({bundleId:id,url:RELEASE_BASE+id+'/web-bundle.zip',checksum:m.sha256,artifactType:'zip'});
   }
   if(tripVisible()||await nativeTripActive()){progress.hidden=true;status('Pacote baixado. Encerre a viagem antes de aplicar.');if(prompt.open)prompt.close();return;}
   showProgress('Aplicando atualização…',100,'Download concluído');
   await LiveUpdate.setNextBundle({bundleId:id});
   status('Atualização pronta. Reiniciando…');showProgress('Reiniciando aplicativo…',100,'Concluído');
   await new Promise(resolve=>setTimeout(resolve,250));
   await LiveUpdate.reload();
  }catch{progress.hidden=true;status('Falha ao atualizar. Tente novamente.');}
  finally{if(listener)try{await listener.remove();}catch{}installing=false;busy=false;unlockSettings?.();el('applyUpdate').disabled=false;promptApply.disabled=false;promptLater.disabled=false;el('promptProgress').hidden=progress.hidden;}
 };
 el('applyUpdate').onclick=applyUpdate;promptApply.onclick=applyUpdate;
 const ready=await LiveUpdate.ready();
 if(ready.rollback)status('Atualização anterior revertida; versão original restaurada.');
 const checkWhenDue=()=>{if(document.visibilityState==='visible'&&Date.now()>=nextCheck)check();};
 setInterval(checkWhenDue,15000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){promptedTag=null;showPrompt();check();}});
 window.addEventListener('online',()=>{if(document.visibilityState==='visible'&&Date.now()-lastCheck>=15000)check();});
 await check();
}
