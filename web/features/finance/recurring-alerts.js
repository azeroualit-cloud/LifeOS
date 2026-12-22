const finiteAmount = value => {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
  const amount=Number(value);
  const cents=Math.round(amount*100);
  return Number.isSafeInteger(cents)?cents:null;
};

// A configured estimate is not an adaptive spending baseline.
export function recurringAlerts(data, settings, today, formatEuro) {
  if (!settings.recurringOn) return [];
  const month=today.slice(0,7);
  const pct=Number(settings.recP), minimum=finiteAmount(settings.recE);
  if (!Number.isFinite(pct)||pct<0||minimum===null||minimum<0) return [];
  const alerts=[];
  for(const entry of data.recurring||[]){
    const name=entry.name, estimate=finiteAmount(entry.estimate);
    if(!name||estimate===null||estimate<=0)continue;
    let actual=0;
    for(const t of data.transactions||[]){
      const day=typeof t.date==='string'?t.date.slice(0,10):'';
      if(t.type!=='Spesa'||(t.status&&t.status!=='Eseguito')||
         !/^\d{4}-\d{2}-\d{2}$/.test(day)||!day.startsWith(month)||day>today||
         (t.category!==name&&t.displayCategory!==name)) continue;
      const amount=finiteAmount(t.amount);
      if(amount!==null&&amount<0)actual-=amount;
    }
    const excess=actual-estimate;
    if(excess*100>estimate*pct&&excess>=minimum){
      alerts.push({key:'recurring-'+name,title:name,
        body:`${formatEuro(actual/100)}, il ${Math.round(excess/estimate*100)}% sopra la stima configurata (${formatEuro(estimate/100)}).`,
        legacyBody:`${formatEuro(actual/100)}, il ${Math.round(excess/estimate*100)}% sopra la norma (${formatEuro(estimate/100)}).`,
        dismissal:JSON.stringify([month,name,estimate,pct,minimum])});
    }
  }
  return alerts;
}
