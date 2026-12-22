// Diary values belong to the portion, whereas catalog nutrients are per 100 units.
const macroFields = {protein:'protein', carbohydrate:'carbs', fat:'fat', fibre:'fibre', labelCalories:'kcal'};
const round = (value, precision) => Math.round(value * precision) / precision;

export function percentage(total, goal) {
  if (!Number.isFinite(total) || !Number.isFinite(goal) || goal <= 0 || total < 0) return null;
  // Match Decimal half-up on iOS, including a half point after summing decimal portions.
  const share = total * 100 / goal;
  return Math.round(share + Number.EPSILON * Math.max(1,share) * 2);
}

export function scaleMicros(app, factor) {
  const values = app.nutrientValues || {};
  for (const [key, value] of Object.entries(values)) {
    const n = typeof value === 'number' ? value : value?.amount;
    if (Number.isFinite(n)) values[key] = {
      ...(typeof value === 'object' ? value : {}), amount: round(n * factor,10000)
    };
  }
}

// Swift UUID strings are uppercase. Older arbitrary keys remain case-sensitive.
const diaryUUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function checkIdentity({id,app}) {
  if (!app || !Object.hasOwn(app,'id')) return;
  const equivalent = typeof app.id === 'string' && typeof id === 'string' && diaryUUID.test(id) &&
    app.id.toLowerCase() === id.toLowerCase();
  if (typeof app.id !== 'string' || !app.id || (app.id !== id && !equivalent)) {
    throw Error('Identificativo della voce discordante.');
  }
}

// Reject the response before presenting a misleading partial total.
export function checkedEntries(entries = []) {
  for (const row of entries) checkIdentity(row);
  return entries;
}

function complete(row) {
  checkIdentity(row);
  const {id, app} = row;
  app.id = id;
  app.date = Date.parse(row.at)/1000 - 978307200;
  app.revision = row.revision ?? 0;
  app.confirmed ??= false;
  for (const [key,field] of Object.entries(macroFields)) {
    if (row[field] != null) app[key] = row[field];
  }
  app.protein ??= 0;
  app.carbohydrate ??= 0;
  app.fat ??= 0;
  if (app.supplementQuantity > 0) {
    delete app.portionGrams;
    delete app.portionMillilitres;
    row.grams = app.supplementUnit === 'gram' ? app.supplementQuantity : null;
    row.ml = app.supplementUnit === 'millilitre' ? app.supplementQuantity : null;
  }
  return row;
}

export function createDiaryRow(food, qty, unit, at, amount, app) {
  const {kcal,protein,carbs,fat,fibre,base} = amount;
  if (food.family === 'supplement') {
    app.supplementQuantity = qty;
    app.supplementUnit = unit==='g' ? 'gram' : unit==='ml' ? 'millilitre' : unit;
  }
  return complete({
    id:crypto.randomUUID().toUpperCase(),at,name:food.name,
    grams:food.basis==='ml'?null:base,ml:food.basis==='ml'?base:null,
    kcal,protein,carbs,fat,fibre,revision:0,modified:Date.now(),app
  });
}

export function rescaleRow(row, qty) {
  const old = Number(row.app?.supplementQuantity ?? row.grams ?? row.ml);
  if (!(old>0) || !(qty>0) || !Number.isFinite(qty) || qty===old) return null;
  const app = JSON.parse(JSON.stringify(row.app || {}));
  const result = {...row,app,modified:Date.now()};
  scaleMicros(app,qty/old);
  if (app.supplementQuantity) app.supplementQuantity = qty;
  for(const [field,key] of [['grams','portionGrams'],['ml','portionMillilitres']]){
    if(row[field]!=null) result[field]=qty;
    if(app[key]!=null) app[key]=qty;
  }
  for(const [key,field] of Object.entries(macroFields)){
    const value = row[field] ?? app[key];
    result[field] = value==null ? null : round(Number(value)*qty/old,1000);
  }
  return complete(result);
}
