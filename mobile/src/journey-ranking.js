// Generalized travel cost in minutes, independent of displayed duration.
export const TRANSFER_PENALTY=12;
export const EXTRA_WALK_COST_PER_METER=1/75;
export function recommendedCost(p){
 return p.minutes+TRANSFER_PENALTY*p.transfers+EXTRA_WALK_COST_PER_METER*p.walking;
}
export const compareFastest=(a,b)=>a.minutes-b.minutes||a.transfers-b.transfers||a.walking-b.walking;
export const compareRecommended=(a,b)=>recommendedCost(a)-recommendedCost(b)||compareFastest(a,b);
