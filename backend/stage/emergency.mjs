import { problem } from '../common/http.mjs';
// Emergency freeze, not a rollback to unsafe legacy code. Explicit allowlist
// of canonical read surfaces; no write, no notification dispatch, no network preview.
const nativeReaders = new Set([
	'getSettings',
	'getFinanceCategoryOptions',
	'getFinanceCategoryPeriod',
	'getFinanceOverview',
	'getFinanceData',
	'getFinancePlans',
	'getMovement',
	'getLifeData',
	'getBloom',
	'getBloomItem',
	'getRevisions110',
	'listFoods',
	'listFoodChanges',
	'listFoodDiary',
	'listFoodDiaryDays',
	'listHealthDays',
	'listHealthWorkouts',
	'healthSyncSummary',
	'listAlertLog',
	'getFinanceRaw',
	'getFinanceMeta',
	'getReportSpending110',
	'getFinancePlanMovements',
	'getMovementIdentity110',
	'getForecastSettings',
	'getFinanceCategoryUsage',
	'getDeskRows',
	'getDeskShifts',
]);
const webReaders = new Set([
	'/api/v2/finance/catalog',
	'/api/v2/finance/catalog/legacy',
	'/api/v2/finance/movements',
	'/api/v2/finance/period',
	'/api/v2/finance/budget',
	'/api/v2/finance/plans',
	'/api/v2/finance/overview',
	'/api/v2/finance/history',
	'/api/v2/finance/forecast',
	'/api/v2/nutrition/day',
	'/api/v2/nutrition/foods',
	'/api/v2/nutrition/period',
	'/api/v2/nutrition/goals',
	'/api/v2/nutrition/stacks',
	'/api/v2/activities',
	'/api/v2/personal-events',
	'/api/v2/bloom',
	'/api/v2/bloom/item',
	'/api/v2/habits',
	'/api/v2/dashboard',
	'/api/v2/settings/web-layout',
	'/api/v2/health',
	'/api/v2/health/tdee',
	'/api/v2/alerts',
	'/api/v2/alerts/settings',
	'/api/v2/admin/status',
]);
export function emergencyResponse(request, access) {
	if (access === undefined || access === 'normal') return null;
	if (access !== 'read-only') return problem('Unverified stage access', 503);
	const path = new URL(request.url).pathname;
	if (request.method === 'GET' && webReaders.has(path)) return null;
	if (request.method === 'POST' && path.startsWith('/api/') && nativeReaders.has(path.slice(5))) return null;
	if (request.method === 'GET' && path === '/') {
		return new Response(
			'<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>LifeOS - manutenzione</title><main><h1>LifeOS in sola lettura</h1><p>Le scritture sono temporaneamente sospese per proteggere i dati. Non cancellare i dati locali o ripetere manualmente gli inserimenti. Riprova dopo il ripristino.</p></main></html>',
			{ status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'retry-after': '120' } },
		);
	}
	return new Response(JSON.stringify({ error: 'Maintenance: read-only; pending writes not accepted' }), {
		status: 503,
		headers: { 'content-type': 'application/json', 'retry-after': '120' },
	});
}
