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
      if(!c||typeof c.name!=="string"||!c.name.trim()||
         (typeof c.amount!=="number"&&!(typeof c.amount==="string"&&c.amount.trim())))continue;
      const cents=Math.round(Number(c.amount)*100);
      if(!Number.isSafeInteger(cents)||cents<0||Number(c.amount)<0)continue;
      const name=nameKey(c.name);
      if(!labels.has(name))labels.set(name,c.name.trim()||"Altro");
      values.set(name,(values.get(name)||0)+cents);
    }
    // The API includes empty calendar months even before tracked movements.
    // Their coverage is unknown; never turn those rows into zero totals.
    if(values.size)history.set(row.month,values);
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
  // Legacy report supplies observed totals, not a completeness attestation.
  // Never infer that an absent category was zero, even in a month with
  // other categories. Use only consecutive explicit observations.
  const comparisons=new Map();
  if(reference) for(const name of labels.keys()){
    const actual=history.get(reference).get(name);
    if(actual===undefined)continue;
    const observed=[];
    for(const month of baseline){
      const value=history.get(month).get(name);
      if(value===undefined)break;
      observed.push(value);
    }
    if(observed.length<2)continue;
    const avg=observed.reduce((sum,value)=>sum+value,0)/observed.length;
    comparisons.set(name,{name,actual,avg,months:observed.length,delta:Math.round(actual-avg)});
  }
  const focused=[...comparisons.values()].filter(r=>{
    const size=Math.abs(r.delta);
    return size>=3500&&(size>=10000||r.avg===0||size>=r.avg*.20);
  }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||labels.get(a.name).localeCompare(labels.get(b.name),"it")).slice(0,3);
  const end=key<current?key:current;
  const slots=Array.from({length:12},(_,i)=>prevMonth(end,11-i));
  return {labels,history,reference,baseline,comparisons,focused,slots,current};
}

// UI discovery only: use today's catalog group labels, never reclassify
// historical movements or alter the category key consumed by trendModel.
export function trendGroups(labels, configuredGroups) {
  const claimed=new Set(), groups=[];
  for(const [name, categories] of configuredGroups){
    if(typeof name!=='string'||!name.trim()||!Array.isArray(categories))continue;
    const id='group:'+nameKey(name);
    let group=groups.find(g=>g.id===id);
    if(!group)group={id,label:name,keys:[]};
    for(const category of categories){
      if(typeof category!=='string'||!category.trim())continue;
      const key=nameKey(category);
      if(!labels.has(key)||claimed.has(key))continue;
      claimed.add(key);group.keys.push(key);
    }
    if(group.keys.length&&!groups.includes(group))groups.push(group);
  }
  const other=[...labels.keys()].filter(k=>!claimed.has(k));
  if(other.length)groups.push({id:'history',label:'Storico non classificato',keys:other});
  return groups;
}
