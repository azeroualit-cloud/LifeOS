// Existing daily references, in each nutrient's catalog unit.
export const dailyReferences = Object.freeze({ vitaminC: 105, zinc: 12, vitaminA: 750, vitaminD: 15, vitaminE: 13, vitaminK: 135, vitaminB1: 1, vitaminB2: 1.6, vitaminB3: 18, vitaminB5: 5,
  vitaminB6: 1.6, folate: 330, vitaminB12: 4, calcium: 950, chloride: 2300, copper: 1.4, iron: 10, iodine: 150, magnesium: 350, manganese: 2.5, phosphorus: 550,
  potassium: 3500, selenium: 55, sodium: 1500, ala: 1250, epaDha: 250 });

export function dailyGoal(key, custom, fallback = null) {
  const value = typeof custom === 'string' ? Number(custom) : custom;
  if (Number.isFinite(value) && value > 0) return value;
  return dailyReferences[key] ?? fallback;
}

// Older records store the amount directly, newer ones include provenance.
export function nutrientValue(entry, key) {
  const values = entry.app?.nutrientValues || {};
  const raw = values[key] ?? (key === 'folate' ? values.folateMass : null);
  const value = typeof raw === 'object' ? raw?.amount : raw;
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return {amount, estimated: Boolean(raw?.estimateSource)};
}
