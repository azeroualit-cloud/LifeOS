// Category strings are stored on historical transactions and in notification rules.
// Only the selectable catalog changes when an administrator edits a group.
export function expenseGroups(groups) {
  const clean = [];
  const seen = new Set();
  for (const group of groups) {
    const name = String(group.name ?? '').trim();
    if (!name || !Array.isArray(group.items)) continue;
    const items = [];
    for (const raw of group.items) {
      const key = String(raw ?? '').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      items.push(key);
    }
    if (items.length) clean.push([name,items]);
  }
  return {clean,seen};
}

function weekdays(rule) {
  const days = rule.days?.length ? rule.days : [1,2,3,4,5,6,7];
  return JSON.stringify([...new Set(days)].sort());
}

export function duplicateThreshold(rule, existing) {
  if (rule.type !== 'categoryOver' || rule.enabled === false) return false;
  return existing.some(other =>
    other.id !== rule.id && other.enabled !== false && other.type === rule.type &&
    other.params?.category === rule.params.category &&
    Number(other.params?.amount) === Number(rule.params.amount) &&
    (other.time || '09:00') === (rule.time || '09:00') &&
    (other.delivery || 'sound') === (rule.delivery || 'sound') &&
    weekdays(other) === weekdays(rule));
}
