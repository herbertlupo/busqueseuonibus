// Generalized travel cost in minutes, independent of displayed duration.
export const TRANSFER_PENALTY=12;
export const EXTRA_WALK_COST_PER_METER=1/75;
export function recommendedCost(p){
 return p.minutes+TRANSFER_PENALTY*p.transfers+EXTRA_WALK_COST_PER_METER*p.walking;
}
export const compareFastest=(a,b)=>a.minutes-b.minutes||a.transfers-b.transfers||a.walking-b.walking;
export const compareRecommended=(a,b)=>recommendedCost(a)-recommendedCost(b)||compareFastest(a,b);

// Reserve a useful one-transfer option per final line, favoring short final walks.
export function destinationAlternatives(plans,key,endMeters){
 const meters=p=>Number.isFinite(endMeters(p))?Math.max(0,endMeters(p)):0;
 const sorted=plans.filter(p=>p.transfers===1).sort((a,b)=>recommendedCost(a)+meters(a)/40-recommendedCost(b)-meters(b)/40||compareRecommended(a,b));
 const seen=new Set();return sorted.filter(p=>{const k=key(p);if(seen.has(k))return false;seen.add(k);return true;});
}
