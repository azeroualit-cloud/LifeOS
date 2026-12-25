import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { seedAlerts, month } from './alerts-layout-fixture.mjs';
const defaults = { version: 1, density: 'comfortable', groups: { panels: { columns: 'auto', order: [], hidden: [] } } };
test('Alert rule/log grid preferences accept only density and bounded column cap, never dynamic IDs, and preserve financial state', async () => {
	const s = await startStageWorker();
	try {
		await seedAlerts(s.DB);
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const path = '/api/v2/settings/web-layout?page=alerts';
		const post = (token, layout, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': scope },
				body: JSON.stringify({ expectedToken: token, layout }),
			});
		const response = await get(path);
		assert.equal(response.status, 200);
		const state = await response.json(),
			original = await s.DB.prepare("SELECT * FROM web_settings WHERE key='alerts'").first();
		const domain = await (await get('/api/v2/alerts?month=' + month)).json();
		const budget = await (await get('/api/v2/settings/web-layout?page=budget')).json();
		const settings = await (await get('/api/v2/alerts/settings')).json(),
			drafts = await (await get('/api/v2/alerts/drafts')).json(),
			log = (await s.DB.prepare('SELECT * FROM web_alert_log').all()).results;
		assert.deepEqual(state.layout, defaults);
		assert.equal(domain.rules.length, 3);
		assert.ok(domain.attention.focused.length);
		assert.ok(domain.recurring.candidates.length);
		assert.equal(domain.log.length, 1);
		assert.equal(domain.notificationWrites, false);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM web_settings WHERE key LIKE 'web-layout-v1:%'").first()).n, 0);
		const next = structuredClone(defaults);
		next.density = 'compact';
		next.groups.panels.columns = 1;
		for (const patch of [
			{ columns: 3 },
			{ columns: 0 },
			{ hidden: ['fuel-layout-rule'] },
			{ order: ['fuel-layout-rule'] },
			{ hidden: ['log'] },
		]) {
			const bad = structuredClone(next);
			Object.assign(bad.groups.panels, patch);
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
		assert.deepEqual(await (await get('/api/v2/alerts?month=' + month)).json(), domain);
		assert.deepEqual(await (await get('/api/v2/alerts/settings')).json(), settings);
		assert.deepEqual(await (await get('/api/v2/alerts/drafts')).json(), drafts);
		assert.deepEqual((await s.DB.prepare('SELECT * FROM web_alert_log').all()).results, log);
		assert.deepEqual(await s.DB.prepare("SELECT * FROM web_settings WHERE key='alerts'").first(), original);
	} finally {
		await s.close();
	}
});
