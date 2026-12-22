const nameKey=name=>String(name||"Altro").trim().toLocaleLowerCase("it-IT")||"altro";
const validMonth=/^20\d\d-(0[1-9]|1[0-2])$/;
export function trendModel(rows,key,current,configured,prevMonth) {
  const labels=new Map(configured.filter(n=>typeof n==="string"&&n.trim())
    .map(n=>[nameKey(n),n.trim()]));
  const history=new Map();
  for(const row of rows) {
    if(!validMonth.test(row?.month)||row.month>current||!Array.isArray(row.categories))continue;
    const values=new Map();
    for(const c of row.categories) {
      if(!c||typeof c.name!=="string"||!Number.isFinite(Number(c.amount))||Number(c.amount)<0)continue;
      const name=nameKey(c.name);
      if(!labels.has(name))labels.set(name,c.name.trim()||"Altro");
      values.set(name,(values.get(name)||0)+Math.round(Number(c.amount)*100));
    }
    // The API includes empty calendar months even before tracked movements.
    // Their coverage is unknown; never turn those rows into zero totals.
    if([...values.values()].some(v=>v>0))history.set(row.month,values);
  }
  const closedLimit=key<current?key:prevMonth(current);
  // Never promote an older anomaly to the latest closed month. Unknown
  // coverage breaks the contiguous comparison, but not the historical chart.
  const reference=history.has(closedLimit)?closedLimit:null;
  const baseline=[];
  if(reference) for(let distance=1;distance<=3;distance++){
    const month=prevMonth(reference,distance);
    if(!history.has(month)) break;
    baseline.push(month);
  }
  const focused=reference&&baseline.length>=2?[...labels.keys()].map(name=>{
    const actual=history.get(reference).get(name)||0;
    const avg=baseline.reduce((sum,m)=>sum+(history.get(m).get(name)||0),0)/baseline.length;
    return {name,actual,avg,delta:Math.round(actual-avg)};
  }).filter(r=>{
    const size=Math.abs(r.delta);
    return size>=3500&&(size>=10000||r.avg===0||size>=r.avg*.20);
  }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||labels.get(a.name).localeCompare(labels.get(b.name),"it")).slice(0,3):[];
  const end=key<current?key:current;
  const slots=Array.from({length:12},(_,i)=>prevMonth(end,11-i));
  return {labels,history,reference,baseline,focused,slots,current};
}
