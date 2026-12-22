import {percentage,checkedEntries} from './diary.js';
import {dailyGoal} from './micronutrients.js';

// Match NativeNutrientPeriod. A day with meals but no measurement for a
// particular nutrient contributes neither to its average nor to days below.
export function nutrientPeriod(entries, n, keys, goals, {localDay,value,hasMicro}) {
  const loggedDays = new Set();
  const totals = new Map(keys.map(key=>[key,new Map()]));
  let withData = 0;
  for (const entry of entries) {
    const day = localDay(new Date(entry.at));
    loggedDays.add(day);
    if (hasMicro(entry)) withData++;
    for (const [key,days] of totals) {
      const amount = value(entry,key);
      if (!Number.isFinite(amount) || amount < 0) continue;
      days.set(day,(days.get(day) ?? 0) + amount);
    }
  }

  const rows = [];
  for (const [k,days] of totals) {
    const ref = dailyGoal(k,goals[k],0);
    if (!ref) continue;
    const known = days.size > 0;
    const values = [...days.values()];
    const avg = known ? values.reduce((sum,amount)=>sum+amount,0)/days.size : 0;
    rows.push({k,ref,known,avg,pct:percentage(avg,ref),daysWithValues:days.size,
      below:values.filter(amount=>amount<ref).length});
  }
  const meals = entries.length;
  return {rows,logged:loggedDays.size,n,coverage:meals ? Math.round(withData/meals*100) : 0,meals};
}

// The period picker may be changed while an earlier request is in flight.
export function createPeriodReader() {
  let latest = 0;
  return async function readPeriod(state, {from,to}, request, render) {
    const key = from + ':' + to;
    // Error rendering re-enters this reader. Only Retry or a new interval
    // invalidates the key, otherwise a persistent failure loops indefinitely.
    if (state.key === key && (state.days || state.loading || state.error)) return;
    const generation = ++latest;
    Object.assign(state,{key,loading:true,error:'',days:null});
    let days = null, error = '';
    try {
      days = checkedEntries((await request('listFoodDiaryDays',[from,to])).entries ?? []);
    } catch (reason) {
      error = String(reason?.message || reason);
    }
    if (generation !== latest || state.key !== key) return;
    Object.assign(state,{days,error,loading:false});
    render();
  };
}
