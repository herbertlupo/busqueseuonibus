export const DEFAULT_GEOAPIFY_KEY='0f37afa387bf4500903ca7d5c6d2db92';
export function normalizeGeoKey(value){
 const raw=String(value??'').trim(),valid=s=>/^[a-zA-Z0-9_-]{16,128}$/.test(s);
 if(valid(raw))return raw;
 if(!/^https:\/\/api\.geoapify\.com\//i.test(raw))return '';
 const match=raw.match(/[?&]apiKey=([^&#]+)/);
 try{const key=match?decodeURIComponent(match[1]):'';return valid(key)?key:'';}catch{return '';}
}
export function addressBias(position){
 const lat=position?.lat,lon=position?.lon;
 return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-34&&lat<=6&&lon>=-74&&lon<=-34?'proximity:'+lon.toFixed(2)+','+lat.toFixed(2):'proximity:-46.6333,-23.5505';
}
export function geoQuery(value,key,position){
 return new URLSearchParams({text:value+', Brasil',filter:'countrycode:br',bias:addressBias(position),limit:'10',lang:'pt',format:'json',apiKey:key});
}
export function autocompleteQuery(value,key,position){
 return new URLSearchParams({text:value,filter:'countrycode:br',bias:addressBias(position),limit:'7',lang:'pt',format:'json',apiKey:key});
}
const words=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export function geoResults(data,query=''){
 const terms=words(query).filter(w=>w.length>1&&!['de','do','da','dos','das','em','no','na','brasil'].includes(w)),address=/^(?:rua|avenida|av\.?|r\.|travessa|estrada|rodovia|alameda|praca)\s/i.test(query)||/\b\d{2,}\b/.test(query);
 const rows=(Array.isArray(data?.results)?data.results:[]).filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&typeof x.formatted==='string');
 function score(x){
  if(address||!terms.length)return 0;
  const named=words(x.name||x.address_line1),full=words(x.formatted),matching=terms.filter(w=>full.includes(w)||named.includes(w)).length,inName=terms.filter(w=>named.includes(w)).length;
  return matching*20+inName*12+(x.result_type==='amenity'&&inName?10:0);
 }
 return rows.sort((a,b)=>score(b)-score(a)).map(x=>({name:x.formatted,title:x.result_type==='amenity'&&x.name?x.name:x.address_line1||x.name||x.formatted,subtitle:x.address_line2||x.formatted,lat:x.lat,lon:x.lon}));
}
