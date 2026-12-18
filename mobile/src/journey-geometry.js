import {distance} from './catalog.js';
export function legGeometry(points,stops){
 const fallback=stops.map(s=>[s.lat,s.lon]);
 if(!Array.isArray(points)||points.length<2||stops.length<2)return {points:fallback,approximate:true};
 let prev=0,first=-1,last=-1;
 for(const s of stops){
  let best=Infinity,index=-1;
  for(let i=prev;i<points.length;i++){
   const pt=points[i];if(!Array.isArray(pt)||!Number.isFinite(pt[0])||!Number.isFinite(pt[1]))continue;
   const d=distance(s,{lat:pt[0],lon:pt[1]});
   if(d<best){best=d;index=i;}
   if(d<8)break;
  }
  if(index<0||best>150)return {points:fallback,approximate:true};
  if(first<0)first=index;
  last=index;prev=index;
 }
 if(last<=first)return {points:fallback,approximate:true};
 return {points:points.slice(first,last+1),approximate:false};
}
