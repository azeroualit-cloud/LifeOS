import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { seedCatalog } from './catalog-layout-fixture.mjs';
const defaults = { version: 1, density: 'comfortable', groups: { groups: { columns: 'auto', order: [], hidden: [] } } };
test('Catalog group preferences accept only density and bounded column cap, never dynamic IDs, and preserve financial state', async () => {
	const s = await startStageWorker();
	try {
		await seedCatalog(s.DB);
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const path = '/api/v2/settings/web-layout?page=catalog';
		const post = (token, layout, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': scope },
				body: JSON.stringify({ expectedToken: token, layout }),
			});
		const response = await get(path);
		assert.equal(response.status, 200);
		const state = await response.json(),
			original = await s.DB.prepare('SELECT * FROM finance_categories_v2 ORDER BY id')
				.all()
				.then((r) => r.results);
		const domain = await (await get('/api/v2/finance/catalog')).json();
		const budget = await (await get('/api/v2/settings/web-layout?page=budget')).json();
		const native = await (await get('/api/v2/settings/app-layout')).json();
		const usage = await (await get('/api/v2/finance/catalog/usage')).json();
		const links = (await s.DB.prepare('SELECT * FROM finance_movement_category_v2 ORDER BY movement_source_row').all()).results;
		assert.deepEqual(state.layout, defaults);
		assert.ok(domain.groups.some((g) => g.id === 'archived-g' && g.archived));
		assert.ok(domain.categories.some((c) => c.id === 'transfer-c' && c.kind === 'transfer'));
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM web_settings WHERE key LIKE 'web-layout-v1:%'").first()).n, 0);
		const next = structuredClone(defaults);
		next.density = 'compact';
		next.groups.groups.columns = 1;
		for (const patch of [{ columns: 5 }, { columns: 0 }, { hidden: ['long-g'] }, { order: ['long-g'] }, { hidden: ['archived-c'] }]) {
			const bad = structuredClone(next);
			Object.assign(bad.groups.groups, patch);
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
		assert.deepEqual(await (await get('/api/v2/finance/catalog')).json(), domain);
		assert.deepEqual(await (await get('/api/v2/finance/catalog/usage')).json(), usage);
		assert.deepEqual(await (await get('/api/v2/settings/app-layout')).json(), native);
		assert.deepEqual((await s.DB.prepare('SELECT * FROM finance_movement_category_v2 ORDER BY movement_source_row').all()).results, links);
		assert.deepEqual(
			await s.DB.prepare('SELECT * FROM finance_categories_v2 ORDER BY id')
				.all()
				.then((r) => r.results),
			original,
		);
	} finally {
		await s.close();
	}
});
