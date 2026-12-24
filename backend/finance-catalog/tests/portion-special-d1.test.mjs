import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('native bone-in serving and cocktail count preserve exact gross/edible quantities on web and rescale stored historical nutrition only', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			},
			day = '2026-10-15';
		const get = (path) => s.mf.dispatchFetch(base + path, { headers });
		const post = (input, scope) =>
			s.mf.dispatchFetch(base + '/api/v2/nutrition/day', {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': scope },
				body: JSON.stringify(input),
			});
		await s.DB.prepare(
			"INSERT INTO web_foods(id,name,family,basis,kcal,protein,carbs,fat,fibre,micro,updated_at) VALUES('bone-fixture','Bone fixture','poultry','g',200,20,0,10,0,'{\"magnesium\":40}','2026-10-01'),('serving-fixture','Serving fixture','drink','g',150,0,10,0,0,'{}','2026-10-01')",
		).run();
		await s.DB.prepare('INSERT INTO web_foods_app VALUES(?,?),(?,?)')
			.bind(
				'bone-fixture',
				JSON.stringify({ boneInEdiblePercent: 70 }),
				'serving-fixture',
				JSON.stringify({ cocktail: { volumeML: 150, alcoholGrams: 12, source: 'synthetic fixture' } }),
			)
			.run();
		const f = await (await get('/api/v2/nutrition/foods?q=fixture')).json(),
			bone = f.foods.find((x) => x.id === 'bone-fixture'),
			serving = f.foods.find((x) => x.id === 'serving-fixture');
		assert.equal(bone.boneInEdiblePercent, 70);
		assert.equal(serving.unit, 'cocktailServing');
		const c1 = {
			type: 'create',
			requestId: '00000000-0000-4000-8000-000000000101',
			foodId: bone.id,
			foodToken: bone.token,
			quantity: 200,
			day,
			time: '12:00',
			servingMode: 'bone',
		};
		const c2 = {
			type: 'create',
			requestId: '00000000-0000-4000-8000-000000000102',
			foodId: serving.id,
			foodToken: serving.token,
			quantity: 2,
			day,
			time: '13:00',
		};
		assert.equal((await post(c1, f.clientScope)).status, 200);
		assert.equal((await post(c2, f.clientScope)).status, 200);
		assert.equal((await post(c1, f.clientScope)).status, 200);
		const d = await (await get('/api/v2/nutrition/day?day=' + day)).json(),
			b = d.entries.find((x) => x.name === 'Bone fixture'),
			a = d.entries.find((x) => x.name === 'Serving fixture');
		assert.equal(b.unit, 'boneGram');
		assert.equal(b.quantity, 200);
		assert.equal(b.app.portionGrams, 140);
		assert.equal(b.app.boneInWeightGrams, 200);
		assert.equal(b.calories, 280);
		assert.equal(b.app.nutrientValues.magnesium.amount, 56);
		assert.equal(a.quantity, 2);
		assert.equal(a.unit, 'cocktailServing');
		assert.equal(a.calories, 300);
		assert.equal(a.app.alcoholGrams, 24);
		assert.equal(a.app.portionGrams, undefined);
		for (const [entry, quantity, requestId] of [
			[b, 300, '00000000-0000-4000-8000-000000000103'],
			[a, 1, '00000000-0000-4000-8000-000000000104'],
		])
			assert.equal(
				(await post({ type: 'rescale', requestId, id: entry.id, expectedToken: entry.token, quantity }, d.clientScope)).status,
				200,
			);
		const changed = await (await get('/api/v2/nutrition/day?day=' + day)).json(),
			bb = changed.entries.find((x) => x.id === b.id),
			aa = changed.entries.find((x) => x.id === a.id);
		assert.equal(bb.quantity, 300);
		assert.equal(bb.app.portionGrams, 210);
		assert.equal(bb.calories, 420);
		assert.equal(bb.app.nutrientValues.magnesium.amount, 84);
		assert.equal(aa.calories, 150);
		assert.equal(aa.app.alcoholGrams, 12);
		assert.equal(aa.app.cocktailServings, 1);
	} finally {
		await s.close();
	}
});
