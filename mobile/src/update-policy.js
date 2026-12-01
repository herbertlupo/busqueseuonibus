export const REPO='herbertlupo/busqueseuonibus';
export const RELEASE_BASE='https://github.com/'+REPO+'/releases/download/';
export function releaseTag(platform,sequence){return (platform==='ios'?'bso-ios-':'bso-mobile-')+sequence;}
export function latestIosTag(releases){
 const tags=releases.filter(r=>!r.draft&&!r.prerelease&&/^bso-ios-[1-9][0-9]*$/.test(r.tag_name||'')).map(r=>r.tag_name);
 return tags.sort((a,b)=>Number(b.slice(8))-Number(a.slice(8)))[0]||null;
}
export function validateManifest(m,current){
 if(!m||m.schema!==1||!Number.isSafeInteger(m.sequence)||m.sequence<=0||(m.platform||'android')!==(current.platform||'android')||m.tag!==releaseTag(current.platform,m.sequence)||typeof m.version!=='string'||!/^\d+\.\d+\.\d+$/.test(m.version)||!/^[a-f0-9]{64}$/.test(m.abi)||!/^[a-f0-9]{64}$/.test(m.sha256))throw Error('Manifesto inválido');
 if(m.sequence<=current.sequence)return 'current';
 return m.abi===current.abi?'ota':'native';
}
export function bytes64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
export async function verifyManifest(envelope,pem,cryptoApi=globalThis.crypto){
 if(!pem||!envelope||typeof envelope.payload!=='string'||typeof envelope.signature!=='string')throw Error('Assinatura ausente');
 const der=bytes64(pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g,''));
 const key=await cryptoApi.subtle.importKey('spki',der,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 const payload=bytes64(envelope.payload);
 if(!await cryptoApi.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes64(envelope.signature),payload))throw Error('Assinatura inválida');
 return JSON.parse(new TextDecoder().decode(payload));
}
