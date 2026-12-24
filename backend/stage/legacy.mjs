import { legacyFinanceOverview } from '../finance-overview/legacy-read.mjs';
import { legacyHabitCheck } from '../habits/application/legacy.mjs';
import { legacyTaskStatus } from '../activities/application/task-status.mjs';
import { legacyLifeRead } from '../activities/application/legacy-read.mjs';
import { changeExistingExpense } from '../finance-routing/change.mjs';
import { readLegacyMovement } from '../finance-routing/existing.mjs';
import { quoteExpense } from '../finance-routing/quote.mjs';
import { saveRoutedExpense } from '../finance-routing/write.mjs';
import { expenseStatus, cancelExpense } from '../finance-routing/status.mjs';
import { romeDay } from '../common/civil-date.mjs';
import { boundedJSON, json, problem } from '../common/http.mjs';
import { handleLegacyFinanceRpc } from '../finance-catalog/application/legacy-rpc.mjs';
import { bloomFoodsAction } from '../bloom-foods/bloomfoods.mjs';
// Only reviewed legacy methods are available in the synthetic stage. Unknown
// finance or settings writers must never silently pass through the old monolith.
const known = new Set([
	'listFoods',
	'listFoodChanges',
	'listFoodDiary',
	'listFoodDiaryDays',
	'saveFoodDiaryEntry',
	'retryFoodDiaryCreate',
	'deleteFoodDiaryEntry',
	'importFoodDiary',
	'getBloom',
	'getBloomItem',
	'importBloom',
	'getSettings',
	'listAlertLog',
	'importHealthSamples',
	'deleteHealthSamples',
	'healthSyncSummary',
	'listHealthDays',
	'listHealthWorkouts',
]);
export async function handleLegacy(request, context) {
	const url = new URL(request.url);
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	if (request.headers.get('origin') !== url.origin) return problem('Origin not allowed', 403);
	if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return problem('JSON required', 415);
	let args;
	try {
		args = await boundedJSON(request, 1500000);
	} catch {
		return problem('Invalid arguments', 400);
	}
	if (!Array.isArray(args) || args.length > 5) return problem('Invalid arguments', 400);
	const method = url.pathname.slice(5);
	if (!/^\w+$/.test(method)) return problem('Not found', 404);
	try {
		const r = await handleLegacyFinanceRpc({
			db: context.DB,
			principal: context.principal,
			method,
			args,
			ledgerScope: context.ledgerScope,
		});
		if (r.handled) return json(r.data);
		const resultContext = [context.DB, context.principal, context.ledgerScope, args[0]];
		if (method === 'changeExpenseDestination' || method === 'changeUtilityBill')
			return json(await changeExistingExpense(...resultContext, romeDay()));
		if (method === 'setRoutineCheck') return json(await legacyHabitCheck(...resultContext));
		if (method === 'setTaskStatus') return json(await legacyTaskStatus(...resultContext));
		if (method === 'getFinanceData')
			return json(await legacyFinanceOverview(context.DB, context.principal, context.ledgerScope, args[0], args[1], romeDay(), true));
		if (method === 'getFinanceOverview')
			return json(await legacyFinanceOverview(context.DB, context.principal, context.ledgerScope, args[0], args[1]));
		if (method === 'getLifeData') return json(await legacyLifeRead(...resultContext));
		if (method === 'getMovement')
			return json(await readLegacyMovement(context.DB, context.principal, context.ledgerScope, Number(args[0])));
		if (method === 'getExpenseRouting') return json(await quoteExpense(...resultContext, romeDay()));
		if (method === 'getExpenseRequestStatus') return json(await expenseStatus(...resultContext));
		if (method === 'cancelExpenseRequest') return json(await cancelExpense(...resultContext));
		if (method === 'saveTransaction' || method === 'saveUtilityBill') return json(await saveRoutedExpense(...resultContext, romeDay()));
		if (known.has(method)) {
			const data = await bloomFoodsAction({ DB: context.DB }, method, args);
			if (data !== undefined) return json(data);
		}
		return problem('Legacy method not yet ported', 501);
	} catch (e) {
		if (/^Finance overview incomplete/.test(e.message)) return problem('Finance overview unavailable', 503);
		return /^Unsupported ordinary utility/.test(e.message)
			? problem('Legacy utility method not yet ported', 501)
			: problem('Legacy request rejected', 409);
	}
}
