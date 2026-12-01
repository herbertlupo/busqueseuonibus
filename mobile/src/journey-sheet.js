import {compareRecommended} from './journey-ranking.js';
export const SNAP_POINTS=[.27,.48,.72];
export function nearestSnap(n){return SNAP_POINTS.reduce((a,b)=>Math.abs(a-n)<=Math.abs(b-n)?a:b);}
export function sortJourneys(plans,mode){
 if(mode==='recommended')return [...plans].sort(compareRecommended);
 const metric=p=>mode==='walk'?p.walking:mode==='transfers'?p.transfers:p.minutes;
 return [...plans].sort((a,b)=>metric(a)-metric(b)||a.minutes-b.minutes||a.walking-b.walking);
}
export function initJourneySheet(root,handle,onResize){
 const workspace=root.querySelector('.workspace'),panel=root.querySelector('.panel-scroll');
 let ratio=.48,drag=null,frame=0,needsFit=false;
 const notify=fit=>{needsFit ||= fit;cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const f=needsFit;needsFit=false;onResize(f);});};
 function apply(value,fit=false){ratio=Math.min(.72,Math.max(.27,value));root.style.setProperty('--journey-sheet-height',(ratio*100)+'%');handle.setAttribute('aria-valuenow',String(Math.round(ratio*100)));notify(fit);}
 handle.addEventListener('pointerdown',e=>{
  if(!root.classList.contains('show-route')||!e.isPrimary||e.button!==0)return;
  drag={id:e.pointerId,y:e.clientY,start:ratio,height:workspace.clientHeight,moved:false};handle.setPointerCapture(e.pointerId);e.preventDefault();
 });
 handle.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dy=drag.y-e.clientY;if(Math.abs(dy)>4)drag.moved=true;apply(drag.start+dy/Math.max(1,drag.height));});
 function finish(e){if(!drag||e.pointerId!==drag.id)return;const next=drag.moved?nearestSnap(ratio):SNAP_POINTS[(SNAP_POINTS.indexOf(nearestSnap(ratio))+1)%SNAP_POINTS.length];drag=null;apply(next,true);}
 handle.addEventListener('pointerup',finish);
 handle.addEventListener('pointercancel',e=>{if(drag){drag.moved=true;finish(e);}});
 handle.addEventListener('keydown',e=>{const i=SNAP_POINTS.indexOf(nearestSnap(ratio));let next;if(e.key==='ArrowUp')next=SNAP_POINTS[Math.min(i+1,2)];else if(e.key==='ArrowDown')next=SNAP_POINTS[Math.max(i-1,0)];else if(e.key==='Home')next=SNAP_POINTS[0];else if(e.key==='End')next=SNAP_POINTS[2];else return;e.preventDefault();apply(next,true);});
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{if(root.classList.contains('show-route'))notify(false);}).observe(root.querySelector('.map-area'));
 return {reset(){apply(.48);panel.scrollTop=0;},expand(){apply(.72,true);}};
}
