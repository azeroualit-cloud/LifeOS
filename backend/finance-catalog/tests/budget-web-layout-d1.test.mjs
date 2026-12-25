import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
const defaults = {
	version: 1,
	density: 'comfortable',
	groups: {
		metrics: { columns: 'auto', order: ['salary', 'committed', 'spent'], hidden: [] },
		details: { columns: 'auto', order: ['commitments', 'plans'], hidden: [] },
	},
};
test('budget layout rejects concealing required metrics/commitments, persists optional preferences atomically, respects scope, and leaves domain data unchanged', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const layout = (page) => '/api/v2/settings/web-layout?page=' + page;
		const post = (input, scope) =>
			s.mf.dispatchFetch(base + layout('budget'), {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': scope },
				body: JSON.stringify(input),
			});
		const original = await get(layout('budget'));
		assert.equal(original.status, 200);
		const receipt = await original.json();
		assert.deepEqual(receipt.layout, defaults);
		assert.equal((await s.DB.prepare("SELECT count(*) n FROM web_settings WHERE key LIKE 'web-layout-v1:%'").first()).n, 0);
		const dashboard = await (await get(layout('dashboard'))).json(),
			budget = await (await get('/api/v2/finance/budget?month=2026-10')).json();
		const update = {
			version: 1,
			density: 'compact',
			groups: {
				metrics: { columns: 1, order: ['spent', 'salary', 'committed'], hidden: [] },
				details: { columns: 1, order: ['plans', 'commitments'], hidden: ['plans'] },
			},
		};
		for (const field of ['salary', 'committed', 'spent']) {
			const bad = structuredClone(update);
			bad.groups.metrics.hidden = [field];
			assert.equal((await post({ expectedToken: receipt.token, layout: bad }, receipt.clientScope)).status, 400);
		}
		for (const patch of [{ hidden: ['commitments'] }, { order: ['plans', 'plans'] }, { columns: 3 }, { hidden: ['foreign'] }]) {
			const bad = structuredClone(update);
			Object.assign(bad.groups.details, patch);
			assert.equal((await post({ expectedToken: receipt.token, layout: bad }, receipt.clientScope)).status, 400);
		}
		assert.equal((await post({ expectedToken: receipt.token, layout: update }, 'wrong')).status, 403);
		assert.equal((await post({ expectedToken: receipt.token, layout: update }, receipt.clientScope)).status, 200);
		const saved = await (await get(layout('budget'))).json();
		assert.deepEqual(saved.layout, update);
		assert.equal((await post({ expectedToken: receipt.token, layout: update }, receipt.clientScope)).status, 200);
		assert.equal((await post({ expectedToken: receipt.token, layout: defaults }, receipt.clientScope)).status, 409);
		assert.deepEqual(await (await get(layout('dashboard'))).json(), dashboard);
		assert.deepEqual(await (await get('/api/v2/finance/budget?month=2026-10')).json(), budget);
		assert.equal((await post({ expectedToken: saved.token, layout: defaults }, receipt.clientScope)).status, 200);
		assert.deepEqual((await (await get(layout('budget'))).json()).layout, defaults);
		const invalid = structuredClone(defaults);
		invalid.groups.details.hidden = ['commitments'];
		const raw = JSON.stringify(invalid);
		await s.DB.prepare("UPDATE web_settings SET doc=?, modified=modified+1 WHERE key='web-layout-v1:budget'").bind(raw).run();
		assert.equal((await get(layout('budget'))).status, 503, 'unsupported stored policy fails closed');
		assert.equal(
			(await post({ expectedToken: saved.token, layout: defaults }, receipt.clientScope)).status,
			503,
			'no overwrite of invalid stored preferences',
		);
		assert.equal((await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:budget'").first()).doc, raw);
	} finally {
		await s.close();
	}
});
