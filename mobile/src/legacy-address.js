// Compatibility for previously saved locations only. No SDK, search, or network calls.
// Preserve original provenance and expiration of legacy locations until they expire.
export const LEGACY_GOOGLE_PROVIDER='GOOGLE_PLACES_UI_KIT';
export const LEGACY_COORDINATE_TTL=28*86400000;
export const isLegacyGooglePoint=p=>p?.provider===LEGACY_GOOGLE_PROVIDER;
export function legacyPointFresh(p,now=Date.now()){
 return !isLegacyGooglePoint(p)||Number.isFinite(p.googleFetchedAt)&&p.googleFetchedAt<=now&&now-p.googleFetchedAt<LEGACY_COORDINATE_TTL;
}
