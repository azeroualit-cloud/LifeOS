import {checkedEntries} from './diary.js';

// Keep request ownership local to each diary, outside persisted state.
export function createDiaryReader() {
  let latest = 0;
  return async function readDay(diary, request, render) {
    const generation = ++latest;
    const day = diary.day;
    diary.loading = true;
    diary.error = '';
    let entries = [];
    let error = '';
    try {
      const result = await request('listFoodDiaryDays', [day, day]);
      entries = checkedEntries(result.entries ?? []);
    } catch (reason) {
      error = String(reason?.message || reason);
    }
    if (generation !== latest) return;
    diary.loading = false;
    if (day !== diary.day) return;
    diary.entries = entries;
    diary.error = error;
    render();
  };
}

function phoneTargets(doc) {
  if (!(Number(doc?.calories) > 0)) return null;
  return {
    kcal: Number(doc.calories), protein: Number(doc.protein) || 0,
    carbs: Number(doc.carbohydrate) || 0, fat: Number(doc.fat) || 0,
    fromPhone: true
  };
}

// A failed read must not be cached as an explicit reset of personal goals.
// Retry on the next render after the cooldown, even with cached values.
export async function readTargets(diary, request, hasTargets, setTargets, render) {
  if (diary.targetsLoading || Date.now() < (diary.targetsRetryAt || 0)) return;
  if (!diary.targetsRetryAt && hasTargets && diary.microGoals !== undefined) return;
  diary.targetsLoading = true;
  try {
    const [targets, goals] = await Promise.allSettled(
      ['nutrition-targets', 'nutrition-goals'].map(async key => {
        const response = await request('getSettings', [key]);
        const doc = response?.doc;
        if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Documento assente');
        if (key === 'nutrition-goals' && Object.hasOwn(doc,'micro') &&
            (!doc.micro || typeof doc.micro !== 'object' || Array.isArray(doc.micro))) {
          throw Error('Obiettivi non validi');
        }
        return response;
      })
    );
    if (targets.status === 'fulfilled') setTargets(phoneTargets(targets.value?.doc));
    if (goals.status === 'fulfilled') {
      const doc = goals.value?.doc;
      diary.microGoals = doc?.micro || {};
      diary.fibreGoal = Number(doc?.fibre) > 0 ? Number(doc.fibre) : 30;
    }
    diary.targetsRetryAt = targets.status === 'rejected' || goals.status === 'rejected'
      ? Date.now() + 15000 : 0;
  } finally {
    diary.targetsLoading = false;
    render();
  }
}
