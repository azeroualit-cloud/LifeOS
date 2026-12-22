export const coverageContract='lifeos-executed-spend-complete-v1';
export const executedScope='Trade Republic+Revolut|Eseguito|Spesa-negative|detail-category-id|Europe/Rome';
const monthPattern=/^20\d\d-(0[1-9]|1[0-2])$/;
const prior=(month,n)=>{
  const [year,m]=month.split('-').map(Number);
  return new Date(Date.UTC(year,m-1-n,1)).toISOString().slice(0,7);
};
const unavailable=reason=>({available:false,reason});

// Proposed normalized contract; do not infer coverage or scope from v1 rows.
// Each included category value is explicit (zero is valid, absence is unknown).
export function historicalReference(snapshot, {categoryId,currentMonth,scope}={}) {
  if(snapshot?.contract!==coverageContract) return unavailable('coverage-contract-missing');
  if(scope!==executedScope||snapshot.scope!==scope) return unavailable('scope-mismatch');
  if(typeof categoryId!=='string'||!categoryId||!monthPattern.test(currentMonth||'')||!Array.isArray(snapshot.months))
    return unavailable('invalid-query');
  const months=new Map();
  for(const row of snapshot.months){
    if(!monthPattern.test(row?.month)||months.has(row.month)) return unavailable('ambiguous-month');
    months.set(row.month,row);
  }
  const observations=[];
  for(let offset=1;offset<=3;offset++){
    const month=prior(currentMonth,offset), row=months.get(month);
    if(row?.coverage!=='complete'||!Array.isArray(row.categories))break;
    const matches=row.categories.filter(c=>c?.id===categoryId);
    if(matches.length!==1||!Number.isSafeInteger(matches[0].spentCents)||matches[0].spentCents<0)break;
    observations.push({month,cents:matches[0].spentCents});
  }
  if(observations.length<2)return unavailable('insufficient-consecutive-complete-months');
  const sorted=observations.map(r=>r.cents).sort((a,b)=>a-b);
  const median=sorted.length===3?sorted[1]:Math.round(sorted[0]/2+sorted[1]/2);
  return {available:true,referenceCents:median,scope,categoryId,observations};
}
