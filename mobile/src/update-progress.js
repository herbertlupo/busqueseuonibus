export function downloadProgress(event){
 const total=event.totalBytes,downloaded=event.downloadedBytes,fraction=event.progress;
 const known=Number.isFinite(total)&&total>0&&Number.isFinite(downloaded)&&downloaded>=0;
 const p=known?downloaded/total:Number.isFinite(fraction)&&fraction>=0?fraction:null;
 const percent=p===null?null:Math.min(100,Math.max(0,Math.floor(p*100)));
 const mb=n=>(n/1000000).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+' MB';
 return {percent,label:known?mb(Math.min(downloaded,total))+' / '+mb(total)+' · '+percent+'%':percent===null?'':percent+'%'};
}
