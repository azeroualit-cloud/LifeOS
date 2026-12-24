import { listFoodChanges } from '../bloom-foods/legacy/foods.mjs';
import { foodToken } from '../nutrition/domain/food.mjs';
import {
	listFoodDiary,
	listFoodDiaryDays,
	saveFoodDiaryEntry,
	retryFoodDiaryCreate,
	deleteFoodDiaryEntry,
	importFoodDiary,
} from '../bloom-foods/legacy/diary.mjs';
import { getSettings } from '../bloom-foods/legacy/settings.mjs';
import {
	importHealthSamples,
	deleteHealthSamples,
	healthSyncSummary,
	listHealthDays,
	listHealthWorkouts,
} from '../bloom-foods/legacy/health.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
// Reviewed compatibility readers/writers only. Never dispatch arbitrary names
// through the historical facade. Other domains have explicit canonical handlers.
const catalogDelta = async (e, since) => ({
	...(await listFoodChanges(e, since, async (row, legacy) => ({ ...legacy, token: await foodToken(row, e.principal) }))),
	revisioned: true,
});
const handlers = Object.freeze({
	listFoods: (e) => catalogDelta(e, null),
	listFoodChanges: (e, a) => catalogDelta(e, a[0]),
	listFoodDiary: (e, a) => listFoodDiary(e, a[0], a[1]),
	listFoodDiaryDays: (e, a) => listFoodDiaryDays(e, a[0], a[1]),
	saveFoodDiaryEntry: (e, a) => saveFoodDiaryEntry(e, a[0]),
	retryFoodDiaryCreate: (e, a) => retryFoodDiaryCreate(e, a[0]),
	deleteFoodDiaryEntry: (e, a) => deleteFoodDiaryEntry(e, a[0], a[1], a[2]),
	importFoodDiary: (e, a) => importFoodDiary(e, a[0], a[1]),
	getSettings: (e, a) => getSettings(e, a[0]),
	importHealthSamples: (e, a) => importHealthSamples(e, a[0]),
	deleteHealthSamples: (e, a) => deleteHealthSamples(e, a[0]),
	healthSyncSummary: (e) => healthSyncSummary(e),
	listHealthDays: (e, a) => listHealthDays(e, a[0], a[1]),
	listHealthWorkouts: (e, a) => listHealthWorkouts(e, a[0], a[1]),
});
export const legacyMethodNames = Object.freeze(Object.keys(handlers));
export const remainingLegacyMethod = (method) => Object.hasOwn(handlers, method);
export async function runRemainingLegacy(context, method, args) {
	const owner = await context.DB.prepare(scopeQuery).all();
	requireSinglePrincipal(context.ledgerScope, owner.results, context.principal);
	if (!remainingLegacyMethod(method)) throw Error('Unknown compatibility method');
	return handlers[method]({ DB: context.DB, LIFEOS_SCHEMA_READY: true, principal: context.principal }, args);
}
