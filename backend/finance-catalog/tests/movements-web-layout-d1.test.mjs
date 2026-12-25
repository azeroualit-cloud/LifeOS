import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { seedMovements } from './movements-layout-fixture.mjs';
const defaults = { version: 1, density: 'comfortable', groups: { filters: { columns: 'auto', order: [], hidden: [] } } };
test('Movement filter preferences accept only density and bounded column cap, never dynamic IDs, and preserve financial state', async () => {
	const s = await startStageWorker();
	try {
		await seedMovements(s.DB);
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const path = '/api/v2/settings/web-layout?page=movements';
		const post = (token, layout, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': scope },
				body: JSON.stringify({ expectedToken: token, layout }),
			});
		const response = await get(path);
		assert.equal(response.status, 200);
		const state = await response.json(),
			original = await s.DB.prepare('SELECT * FROM movements ORDER BY source_row')
				.all()
				.then((r) => r.results);
		const domain = await (await get('/api/v2/finance/movements?from=2026-10-01&to=2026-10-31&limit=50')).json();
		const budget = await (await get('/api/v2/settings/web-layout?page=budget')).json();
		assert.deepEqual(state.layout, defaults);
		assert.equal(domain.rows.length, 50);
		assert.ok(domain.nextCursor);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM web_settings WHERE key LIKE 'web-layout-v1:%'").first()).n, 0);
		const next = structuredClone(defaults);
		next.density = 'compact';
		next.groups.filters.columns = 1;
		for (const patch of [
			{ columns: 5 },
			{ columns: 0 },
			{ hidden: ['fixture-movement-552'] },
			{ order: ['fixture-movement-552'] },
			{ hidden: ['search'] },
		]) {
			const bad = structuredClone(next);
			Object.assign(bad.groups.filters, patch);
			assert.equal((await post(state.token, bad, state.clientScope)).status, 400);
		}
		assert.equal((await post(state.token, next, 'wrong')).status, 403);
		assert.equal((await post(state.token, next, state.clientScope)).status, 200);
		const saved = await (await get(path)).json();
		assert.deepEqual(saved.layout, next);
		assert.equal((await post(state.token, next, state.clientScope)).status, 200);
		assert.equal((await post(state.token, defaults, state.clientScope)).status, 409);
		assert.equal((await post(saved.token, defaults, state.clientScope)).status, 200);
		assert.deepEqual((await (await get(path)).json()).layout, defaults);
		assert.deepEqual(await (await get('/api/v2/settings/web-layout?page=budget')).json(), budget);
		assert.deepEqual(await (await get('/api/v2/finance/movements?from=2026-10-01&to=2026-10-31&limit=50')).json(), domain);
		assert.deepEqual(
			await s.DB.prepare('SELECT * FROM movements ORDER BY source_row')
				.all()
				.then((r) => r.results),
			original,
		);
	} finally {
		await s.close();
	}
});
