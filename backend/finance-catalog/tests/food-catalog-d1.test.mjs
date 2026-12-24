import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
const example = {
	id: 'synthetic-caps',
	name: 'Magnesio sintetico',
	family: 'supplement',
	measurementBasis: 'g',
	nutritionNotDeclared: true,
	calories: 0,
	protein: 0,
	carbohydrate: 0,
	fat: 0,
	fibre: null,
	supplementUnit: 'capsule',
	defaultQuantity: 2,
	nutrientValues: { magnesium: { amount: 3500.1255, estimateSource: 'label' }, potassium: { amount: 10500 } },
	futureFoodMeta: 'preserved',
};
test('canonical catalog accepts native create, web revision edit, delta sync and safe deletion without loss of diary history', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = async (path) => (await stage.mf.dispatchFetch(base + path, { headers })).json();
		const post = (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		assert.equal((await post('/api/saveFood', [example])).status, 200);
		const before = await get('/api/v2/nutrition/foods?q=Magnesio');
		const food = before.foods.find((f) => f.id === example.id);
		assert.equal(food.unit, 'capsule');
		assert.equal(food.per100.magnesium, 3500.1255);
		const first = await (await post('/api/listFoodChanges', [null])).json();
		assert.equal(first.foods.find((f) => f.id === example.id).app.futureFoodMeta, 'preserved');
		const edit = {
			requestId: '00000000-0000-4000-8000-000000000311',
			type: 'edit',
			id: food.id,
			expectedToken: food.token,
			food: { ...example, name: 'Magnesio aggiornato' },
		};
		assert.equal((await post('/api/v2/nutrition/foods', edit, before.clientScope)).status, 200);
		assert.equal((await post('/api/v2/nutrition/foods', edit, before.clientScope)).status, 200);
		assert.equal((await post('/api/saveFood', [example])).status, 409);
		const delta = await (await post('/api/listFoodChanges', [first.stamp])).json();
		assert.equal(delta.foods.find((f) => f.id === food.id).name, 'Magnesio aggiornato');
		assert.equal(delta.foods.find((f) => f.id === food.id).app.nutrientValues.magnesium.estimateSource, 'label');
		const current = (await get('/api/v2/nutrition/foods?q=Magnesio')).foods.find((f) => f.id === food.id);
		const add = {
			requestId: '00000000-0000-4000-8000-000000000312',
			type: 'create',
			foodId: food.id,
			foodToken: current.token,
			quantity: 2,
			day: '2026-12-21',
			time: '12:00',
		};
		assert.equal((await post('/api/v2/nutrition/day', add, before.clientScope)).status, 200);
		const diary = await get('/api/v2/nutrition/day?day=2026-12-21');
		assert.equal(diary.entries[0].kind, 'supplement');
		assert.equal(diary.nutrients.find((n) => n.key === 'magnesium').amount, 70.0025);
		assert.equal(diary.nutrients.find((n) => n.key === 'magnesium').estimated, true);
		assert.equal((await post('/api/deleteFood', [food.id])).status, 409);
		const del = { requestId: '00000000-0000-4000-8000-000000000313', type: 'delete', id: food.id, expectedToken: current.token };
		assert.equal((await post('/api/v2/nutrition/foods', del, before.clientScope)).status, 200);
		assert.equal((await post('/api/v2/nutrition/foods', del, before.clientScope)).status, 200);
		const gone = await (await post('/api/listFoodChanges', [delta.stamp])).json();
		assert.ok(gone.deleted.includes(food.id));
		assert.equal((await post('/api/saveFood', [example])).status, 409);
		assert.equal((await post('/api/importFoods', [[{ ...example, id: 'new-uncommitted' }, example]])).status, 409);
		assert.equal(await stage.DB.prepare("SELECT id FROM web_foods WHERE id='new-uncommitted'").first(), null);
		assert.equal((await get('/api/v2/nutrition/day?day=2026-12-21')).entries[0].id, diary.entries[0].id);
	} finally {
		await stage.close();
	}
});
test('bulk initial native import writes once, a conflicting row aborts the whole chunk, and late extra failure rolls back', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const a = { ...example, id: 'initial-a' },
			b = { ...example, id: 'initial-b' };
		assert.equal((await post('/api/importFoods', [[a, b]])).status, 200);
		const first = await stage.DB.prepare("SELECT id,updated_at FROM web_foods WHERE id LIKE 'initial-%' ORDER BY id").all();
		assert.equal(first.results.length, 2);
		assert.equal((await post('/api/importFoods', [[a, b]])).status, 200);
		assert.deepEqual(
			(await stage.DB.prepare("SELECT id,updated_at FROM web_foods WHERE id LIKE 'initial-%' ORDER BY id").all()).results,
			first.results,
		);
		assert.equal(
			(
				await post('/api/importFoods', [
					[
						{ ...a, name: 'Stale' },
						{ ...b, id: 'initial-c' },
					],
				])
			).status,
			409,
		);
		assert.equal(await stage.DB.prepare("SELECT id FROM web_foods WHERE id='initial-c'").first(), null);
		await stage.DB.prepare(
			"CREATE TRIGGER fail_food_extra BEFORE INSERT ON web_foods_app WHEN NEW.id='initial-d' BEGIN SELECT RAISE(ABORT,'Synthetic failure'); END",
		).run();
		assert.equal(
			(
				await post('/api/importFoods', [
					[
						{ ...a, id: 'initial-c' },
						{ ...b, id: 'initial-d' },
					],
				])
			).status,
			409,
		);
		assert.equal(await stage.DB.prepare("SELECT id FROM web_foods WHERE id='initial-c'").first(), null);
		assert.equal(await stage.DB.prepare("SELECT id FROM web_foods WHERE id='initial-d'").first(), null);
	} finally {
		await stage.close();
	}
});
test('native catalog delta carries exact canonical revision and rejects a stale edit from the previous snapshot', async () => {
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
		assert.equal((await post('/api/saveFood', [example])).status, 200);
		const old = await (await post('/api/listFoodChanges', [null])).json();
		const native = old.foods.find((f) => f.id === example.id);
		const web = await (await stage.mf.dispatchFetch(origin + '/api/v2/nutrition/foods?id=' + example.id, { headers })).json();
		assert.equal(native.token, web.food.token);
		assert.equal(typeof native.token, 'string');
		const changed = { ...example, name: 'Web confirmed' };
		const write = {
			requestId: '00000000-0000-4000-8000-000000000921',
			type: 'edit',
			id: example.id,
			expectedToken: web.food.token,
			food: changed,
		};
		assert.equal((await post('/api/v2/nutrition/foods', write, { 'x-lifeos-scope': web.clientScope })).status, 200);
		assert.equal((await post('/api/saveFood', [{ ...example, name: 'Stale phone' }, native.token])).status, 409);
		const delta = await (await post('/api/listFoodChanges', [old.stamp])).json();
		const fresh = delta.foods.find((f) => f.id === example.id);
		assert.notEqual(fresh.token, native.token);
		const accepted = await post('/api/saveFood', [{ ...example, name: 'New phone edit' }, fresh.token]);
		assert.equal(accepted.status, 200);
		assert.equal((await accepted.json()).saved, true);
	} finally {
		await stage.close();
	}
});
