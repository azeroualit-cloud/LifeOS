import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('native goals and web update share settings, resolve fixed targets, reject stale writes', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = async (path) => (await stage.mf.dispatchFetch(base + path, { headers })).json();
		const post = async (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const native = {
			calorieMode: 'fixed',
			fixedCalories: 2800,
			adjustment: 0,
			proteinUnit: 'grams',
			protein: 150,
			fatUnit: 'grams',
			fat: 80,
			fibre: 35,
			micro: { magnesium: 280 },
			futureField: 'preserved',
		};
		const stamp = Date.now() - 50;
		const first = await post('/api/saveSettings', ['nutrition-goals', native, stamp]);
		assert.equal(first.status, 200);
		assert.equal((await first.json()).saved, true);
		const day = await get('/api/v2/nutrition/day?day=2026-12-21');
		assert.equal(day.macros.calories.goal, 2800);
		assert.equal(day.macros.carbohydrate.goal, 370);
		assert.equal(day.macros.fibre.goal, 35);
		assert.equal(day.nutrients.find((n) => n.key === 'magnesium').goal, 280);
		const before = await get('/api/v2/nutrition/goals');
		assert.equal(before.goals.fixedCalories, 2800);
		const input = { expectedToken: before.token, goals: { ...native, fixedCalories: 3000, micro: { magnesium: 320 } } };
		assert.equal((await post('/api/v2/nutrition/goals', input, before.clientScope)).status, 200);
		const received = await (await post('/api/getSettings', ['nutrition-goals'])).json();
		assert.equal(received.doc.fixedCalories, 3000);
		assert.equal(received.doc.futureField, 'preserved');
		assert.equal(received.doc.micro.magnesium, 320);
		const repeated = await post('/api/v2/nutrition/goals', input, before.clientScope);
		assert.equal(repeated.status, 200);
		const stale = await post('/api/v2/nutrition/goals', { ...input, goals: { ...native, fixedCalories: 2500 } }, before.clientScope);
		assert.equal(stale.status, 409);
		const old = await (await post('/api/saveSettings', ['nutrition-goals', native, stamp])).json();
		assert.equal(old.saved, false);
		assert.equal(old.doc.fixedCalories, 3000);
		const wrong = await post('/api/saveSettings', [
			'nutrition-targets',
			{ calories: 2800, protein: 150, carbohydrate: 370, fat: 80 },
			Date.now() + 1,
		]);
		assert.equal(wrong.status, 409);
		const latest = await get('/api/v2/nutrition/day?day=2026-12-21');
		assert.equal(latest.macros.calories.goal, 3000);
		assert.equal(latest.macros.carbohydrate.goal, 420);
	} finally {
		await stage.close();
	}
});
test('dynamic goals do not invent weight or TDEE, and legacy targets become unavailable after incompatible rule change', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = async (args) =>
			stage.mf.dispatchFetch(base + '/api/saveSettings', { method: 'POST', headers, body: JSON.stringify(args) });
		const day = async () => (await stage.mf.dispatchFetch(base + '/api/v2/nutrition/day?day=2026-12-21', { headers })).json();
		const rule = { calorieMode: 'tdee', adjustment: 300, fixedCalories: 2450, proteinUnit: 'perKG', protein: 2, fatUnit: 'perKG', fat: 1 };
		const now = Date.now() - 100;
		assert.equal((await post(['nutrition-goals', rule, now])).status, 200);
		assert.equal((await day()).macros.calories.goal, null);
		assert.equal(
			(await post(['nutrition-targets', { calories: 2800, protein: 160, carbohydrate: 360, fat: 80, tdee: 2500, weight: 80 }, now + 1]))
				.status,
			200,
		);
		assert.equal((await day()).macros.protein.goal, 160);
		assert.equal((await post(['nutrition-goals', { ...rule, protein: 2.5 }, now + 2])).status, 409);
		const get = async (key) =>
			await (await stage.mf.dispatchFetch(base + '/api/getSettings', { method: 'POST', headers, body: JSON.stringify([key]) })).json();
		const previous = await get('nutrition-goals');
		const changed = await post(['nutrition-goals', { ...rule, protein: 2.5 }, now + 2, previous.token]);
		assert.equal(changed.status, 200);
		assert.equal((await day()).macros.protein.goal, null);
		const targets = await get('nutrition-targets');
		const derived = { calories: 2800, protein: 200, carbohydrate: 320, fat: 80, tdee: 2500, weight: 80 };
		assert.equal((await post(['nutrition-targets', derived, now + 3, targets.token, previous.token])).status, 409);
		assert.equal((await post(['nutrition-targets', derived, now + 3, targets.token, targets.ruleToken])).status, 200);
		assert.equal((await day()).macros.protein.goal, 200);
	} finally {
		await stage.close();
	}
});
test('versioned legacy goal and target writes cannot overwrite a concurrent web revision', async () => {
	const stage = await startStageWorker();
	try {
		const origin = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin,
				'content-type': 'application/json',
				'x-lifeos-plans-version': '2',
			};
		const post = (path, input, extra = {}) =>
			stage.mf.dispatchFetch(origin + path, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(input) });
		const rule = {
			calorieMode: 'fixed',
			fixedCalories: 2800,
			adjustment: 0,
			proteinUnit: 'grams',
			protein: 150,
			fatUnit: 'grams',
			fat: 80,
		};
		assert.equal((await post('/api/saveSettings', ['nutrition-goals', rule, Date.now() - 1])).status, 200);
		const old = await (await post('/api/getSettings', ['nutrition-goals'])).json();
		assert.equal(typeof old.token, 'string');
		const current = await (await stage.mf.dispatchFetch(origin + '/api/v2/nutrition/goals', { headers })).json();
		const web = { ...rule, fixedCalories: 3000 };
		assert.equal(
			(await post('/api/v2/nutrition/goals', { expectedToken: current.token, goals: web }, { 'x-lifeos-scope': current.clientScope }))
				.status,
			200,
		);
		const blind = await post('/api/saveSettings', ['nutrition-goals', rule, Date.now() + 1000]);
		assert.equal(blind.status, 409);
		const conflict = await post('/api/saveSettings', ['nutrition-goals', rule, Date.now() + 1000, old.token]);
		assert.equal(conflict.status, 409);
		const latest = await (await post('/api/getSettings', ['nutrition-goals'])).json();
		assert.equal(latest.doc.fixedCalories, 3000);
		const newRule = { ...web, fixedCalories: 3100 };
		const applied = await post('/api/saveSettings', ['nutrition-goals', newRule, 1, latest.token]);
		assert.equal(applied.status, 200);
		const result = await applied.json();
		assert.equal(result.saved, true);
		assert.equal(result.doc.fixedCalories, 3100);
		const target = await (await post('/api/getSettings', ['nutrition-targets'])).json();
		assert.equal(target.ruleToken, result.token);
		const derived = { calories: 3100, protein: 150, carbohydrate: 445, fat: 80 };
		assert.equal((await post('/api/saveSettings', ['nutrition-targets', derived, 1, target.token, old.token])).status, 409);
		assert.equal((await post('/api/saveSettings', ['nutrition-targets', derived, 1, target.token, target.ruleToken])).status, 200);
	} finally {
		await stage.close();
	}
});
