import { openExistingPrivateClone } from './sqlite-clone.mjs';
import { dispatchAPI } from '../../http/dispatcher.mjs';
import { handleLegacy } from '../../stage/legacy.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const folder = process.argv[2];
if (!folder) throw Error('Private verified backup directory required');
const c = openExistingPrivateClone(folder);
const privateReport = JSON.parse(await readFile(join(folder, 'migration-rehearsal-private.json'), 'utf8'));
const context = { DB: c.adapter, principal: privateReport.principal, ledgerScope: 'single-principal' },
	origin = 'https://local-private.invalid',
	day = romeDay(),
	month = day.slice(0, 7);
const paths = [
	'/api/v2/finance/catalog',
	'/api/v2/finance/movements?from=' + month + '-01&to=' + day + '&limit=50',
	'/api/v2/finance/period?last=' + month + '&count=12',
	'/api/v2/finance/budget?month=' + month,
	'/api/v2/finance/plans?month=' + month,
	'/api/v2/finance/overview?day=' + day,
	'/api/v2/finance/history?year=' + day.slice(0, 4),
	'/api/v2/nutrition/day?day=' + day,
	'/api/v2/nutrition/foods?limit=20',
	'/api/v2/nutrition/goals',
	'/api/v2/nutrition/stacks',
	'/api/v2/activities?month=' + month,
	'/api/v2/personal-events?month=' + month,
	'/api/v2/bloom',
	'/api/v2/habits?day=' + day,
	'/api/v2/dashboard?day=' + day,
	'/api/v2/health?from=' + month + '-01&to=' + day,
	'/api/v2/alerts',
	'/api/v2/admin/status',
];
const native = [
	['getSettings', ['finance-categories']],
	['getSettings', ['nutrition-goals']],
	['getSettings', ['supplement-stacks']],
	['listFoodDiaryDays', [day, day]],
	['getFinanceData', [Number(month.slice(0, 4)), Number(month.slice(5))]],
	['getFinanceOverview', [Number(month.slice(0, 4)), Number(month.slice(5))]],
	['getLifeData', [month]],
	['getBloom', []],
];
try {
	const results = [];
	for (const path of paths) {
		const r = await dispatchAPI(new Request(origin + path), context);
		// Only print route and HTTP status; do not print response body from real clone.
		const body = await r.json();
		results.push({ path: path.split('?')[0], status: r.status, ...(r.status !== 200 ? { error: body.error || 'unavailable' } : {}) });
	}
	for (const [method, args] of native) {
		const r = await handleLegacy(
			new Request(origin + '/api/' + method, {
				method: 'POST',
				headers: { origin, 'content-type': 'application/json' },
				body: JSON.stringify(args),
			}),
			context,
		);
		const body = await r.json();
		results.push({ method, status: r.status, ...(r.status !== 200 ? { error: body.error || 'unavailable' } : {}) });
	}
	console.log(JSON.stringify(results, null, 2));
	console.log('passed', results.filter((x) => x.status === 200).length, 'of', results.length);
	assert.ok(
		results.every((x) => x.status === 200),
		'Real clone smoke has blocked endpoints',
	);
} finally {
	c.close();
}
