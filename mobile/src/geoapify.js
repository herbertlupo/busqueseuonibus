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
 return new URLSearchParams({text:value+', Brasil',filter:'countrycode:br',bias:addressBias(position),limit:'5',format:'json',apiKey:key});
}
export function autocompleteQuery(value,key,position){
 return new URLSearchParams({text:value,filter:'countrycode:br',bias:addressBias(position),limit:'7',lang:'pt',format:'json',apiKey:key});
}
export function geoResults(data){
 return (Array.isArray(data?.results)?data.results:[]).filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&typeof x.formatted==='string').map(x=>({name:x.formatted,title:x.address_line1||x.name||x.formatted,subtitle:x.address_line2||'',lat:x.lat,lon:x.lon}));
}
