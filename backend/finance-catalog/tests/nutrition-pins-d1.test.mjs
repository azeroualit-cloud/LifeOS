import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { seedNutritionPins, day } from './nutrition-pins-fixture.mjs';
const auto = { version: 1, mode: 'auto', ids: [] };
const configured = { version: 1, mode: 'pinned', ids: ['magnesium', 'potassium', 'vitaminD', 'zinc'] };
test('Nutrition pins separate bounded preference, exact CAS, unchanged old nutrition layout, goals, diary and iPhone slot', async () => {
	const s = await startStageWorker();
	try {
		await seedNutritionPins(s.DB);
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const path = '/api/v2/settings/web-layout?page=nutrition-pins',
			oldPath = '/api/v2/settings/web-layout?page=nutrition';
		const post = (path, input, scope) =>
			s.mf.dispatchFetch(base + path, { method: 'POST', headers: { ...headers, 'x-lifeos-scope': scope }, body: JSON.stringify(input) });
		const old = await (await get(oldPath)).json();
		const oldLayout = structuredClone(old.layout);
		oldLayout.density = 'compact';
		assert.equal((await post(oldPath, { expectedToken: old.token, layout: oldLayout }, old.clientScope)).status, 200);
		const savedOld = await (await get(oldPath)).json(),
			goals = await (await get('/api/v2/nutrition/goals')).json(),
			native = await (await get('/api/v2/settings/app-layout')).json(),
			diary = await (await get('/api/v2/nutrition/day?day=' + day)).json();
		const initial = await get(path);
		assert.equal(initial.status, 200);
		const receipt = await initial.json();
		assert.deepEqual(receipt.layout, auto);
		assert.equal(await s.DB.prepare("SELECT * FROM web_settings WHERE key='web-layout-v1:nutrition-pins'").first(), null);
		for (const bad of [
			{ ...configured, ids: [] },
			{ ...configured, ids: ['magnesium', 'magnesium'] },
			{ ...configured, ids: ['foreign'] },
			{ ...configured, ids: ['magnesium', 'potassium', 'vitaminD', 'zinc', 'vitaminK1'] },
			{ ...auto, ids: ['magnesium'] },
			{ ...configured, version: 2 },
			{ ...configured, mode: 'other' },
			{ ...configured, extra: true },
			{ ...configured, ids: [1] },
			{ version: 1, mode: 'auto' },
		]) {
			assert.equal((await post(path, { expectedToken: receipt.token, layout: bad }, receipt.clientScope)).status, 400);
		}
		assert.equal((await post(path, { expectedToken: receipt.token, layout: configured, extra: true }, receipt.clientScope)).status, 400);
		assert.equal((await post(path, { expectedToken: receipt.token, layout: configured }, 'wrong')).status, 403);
		assert.equal((await post(path, { expectedToken: receipt.token, layout: configured }, receipt.clientScope)).status, 200);
		const saved = await (await get(path)).json();
		assert.deepEqual(saved.layout, configured);
		assert.equal((await post(path, { expectedToken: receipt.token, layout: configured }, receipt.clientScope)).status, 200);
		assert.equal((await post(path, { expectedToken: receipt.token, layout: auto }, receipt.clientScope)).status, 409);
		assert.deepEqual(await (await get(oldPath)).json(), savedOld);
		assert.deepEqual(await (await get('/api/v2/nutrition/goals')).json(), goals);
		assert.deepEqual(await (await get('/api/v2/settings/app-layout')).json(), native);
		assert.deepEqual(await (await get('/api/v2/nutrition/day?day=' + day)).json(), diary);
		assert.equal((await post(path, { expectedToken: saved.token, layout: auto }, receipt.clientScope)).status, 200);
		assert.deepEqual((await (await get(path)).json()).layout, auto);
		const raw = JSON.stringify({ ...configured, ids: ['foreign'] });
		await s.DB.prepare("UPDATE web_settings SET doc=?,modified=modified+1 WHERE key='web-layout-v1:nutrition-pins'").bind(raw).run();
		assert.equal((await get(path)).status, 503);
		assert.equal((await post(path, { expectedToken: saved.token, layout: auto }, receipt.clientScope)).status, 503);
		assert.equal((await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:nutrition-pins'").first()).doc, raw);
		assert.deepEqual(await (await get(oldPath)).json(), savedOld);
	} finally {
		await s.close();
	}
});

test('Nutrition pin wire IDs equal the backend canonical nutrient keys', async () => {
	const { nutrientPinKeys } = await import('../../preferences/web-layout-spec.mjs');
	const { keys } = await import('../../nutrition/domain/nutrients.mjs');
	assert.deepEqual(nutrientPinKeys, keys);
	assert.equal(nutrientPinKeys.length, 30);
});
