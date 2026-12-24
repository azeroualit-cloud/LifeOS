// LIFEOS_BLOOM_FOODS_93
// Compatibility dispatch only. Domain implementation lives in legacy/*.mjs.
import { listFoods, listFoodChanges, archiveFoods, saveFood, deleteFood, importFoods } from './legacy/foods.mjs';
import {
	getBloom,
	getBloomItem,
	saveBloomItem,
	trashBloomItem,
	deleteBloomItem,
	saveBloomCollection,
	deleteBloomCollection,
	importBloom,
} from './legacy/bloom.mjs';
import {
	listFoodDiary,
	listFoodDiaryDays,
	saveFoodDiaryEntry,
	retryFoodDiaryCreate,
	deleteFoodDiaryEntry,
	importFoodDiary,
} from './legacy/diary.mjs';
import { getSettings, saveSettings, addAlertLog, listAlertLog } from './legacy/settings.mjs';
import { applyEventOps, applyTypeOps } from './legacy/personal.mjs';
import { importHealthSamples, deleteHealthSamples, healthSyncSummary, listHealthDays, listHealthWorkouts } from './legacy/health.mjs';
export { resetBloomFoodsForTests } from './legacy/schema.mjs';
export { normalizeLegacyBloom, nbItemRow } from './legacy/bloom.mjs';
export { evStr, evPeopleList, evCleanEntry, evApply, evCleanType } from './legacy/personal.mjs';
const BLOOM_FOODS_METHODS = {
	listFoods: (env) => listFoods(env),
	listFoodChanges: (env, a) => listFoodChanges(env, a[0]),
	archiveFoods: (env) => archiveFoods(env),
	saveFood: (env, a) => saveFood(env, a[0]),
	deleteFood: (env, a) => deleteFood(env, a[0]),
	importFoods: (env, a) => importFoods(env, a[0]),
	getBloom: (env) => getBloom(env),
	getBloomItem: (env, a) => getBloomItem(env, a[0]),
	saveBloomItem: (env, a) => saveBloomItem(env, a[0]),
	trashBloomItem: (env, a) => trashBloomItem(env, a[0], a[1] !== false),
	deleteBloomItem: (env, a) => deleteBloomItem(env, a[0]),
	saveBloomCollection: (env, a) => saveBloomCollection(env, a[0]),
	deleteBloomCollection: (env, a) => deleteBloomCollection(env, a[0]),
	importBloom: (env, a) => importBloom(env, a[0]),
	listFoodDiary: (env, a) => listFoodDiary(env, a[0], a[1]),
	listFoodDiaryDays: (env, a) => listFoodDiaryDays(env, a[0], a[1]),
	saveFoodDiaryEntry: (env, a) => saveFoodDiaryEntry(env, a[0]),
	retryFoodDiaryCreate: (env, a) => retryFoodDiaryCreate(env, a[0]),
	deleteFoodDiaryEntry: (env, a) => deleteFoodDiaryEntry(env, a[0], a[1], a[2]),
	importFoodDiary: (env, a) => importFoodDiary(env, a[0], a[1]),
	getSettings: (env, a) => getSettings(env, a[0]),
	saveSettings: (env, a) => saveSettings(env, a[0], a[1], a[2], a[3]),
	addAlertLog: (env, a) => addAlertLog(env, a[0]),
	listAlertLog: (env, a) => listAlertLog(env, a[0]),
	importHealthSamples: (env, a) => importHealthSamples(env, a[0]),
	deleteHealthSamples: (env, a) => deleteHealthSamples(env, a[0]),
	healthSyncSummary: (env) => healthSyncSummary(env),
	listHealthDays: (env, a) => listHealthDays(env, a[0], a[1]),
	listHealthWorkouts: (env, a) => listHealthWorkouts(env, a[0], a[1]),
	applyEventOps: (env, a) => applyEventOps(env, a[0]),
	applyTypeOps: (env, a) => applyTypeOps(env, a[0]),
};
export async function bloomFoodsAction(env, method, args) {
	if (!Object.prototype.hasOwnProperty.call(BLOOM_FOODS_METHODS, method)) return undefined;
	return BLOOM_FOODS_METHODS[method](env, Array.isArray(args) ? args : []);
}
