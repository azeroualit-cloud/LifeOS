import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('manual diary macros use only explicit inputs, derive energy once, preserve fibre unknown and exact revisions', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			},
			day = '2026-10-15',
			get = async () => await (await s.mf.dispatchFetch(base + '/api/v2/nutrition/day?day=' + day, { headers })).json(),
			post = (input, scope) =>
				s.mf.dispatchFetch(base + '/api/v2/nutrition/day', {
					method: 'POST',
					headers: { ...headers, 'x-lifeos-scope': scope },
					body: JSON.stringify(input),
				});
		const empty = await get(),
			c = {
				type: 'create_manual',
				requestId: '00000000-0000-4000-8000-000000000301',
				name: 'Custom meal',
				protein: 20,
				carbohydrate: 30,
				fat: 10,
				fibre: null,
				calories: null,
				day,
				time: '13:15',
			};
		assert.equal((await post(c, empty.clientScope)).status, 200);
		assert.equal((await post(c, empty.clientScope)).status, 200);
		const v = await get();
		assert.equal(v.entries.length, 1);
		const e = v.entries[0];
		assert.equal(e.calories, 290);
		assert.equal(e.fibre, null);
		assert.equal(e.quantity, null);
		assert.equal(e.manual, true);
		assert.equal(e.app.foodID, undefined);
		assert.equal(e.app.labelCalories, undefined);
		const changed = {
			type: 'edit_manual',
			requestId: '00000000-0000-4000-8000-000000000302',
			id: e.id,
			expectedToken: e.token,
			name: 'Custom meal corrected',
			protein: 25,
			carbohydrate: 30,
			fat: 10,
			fibre: 4,
			calories: 330,
		};
		assert.equal((await post(changed, v.clientScope)).status, 200);
		assert.equal((await post(changed, v.clientScope)).status, 200);
		assert.equal((await post({ ...changed, requestId: '00000000-0000-4000-8000-000000000303', protein: 40 }, v.clientScope)).status, 409);
		const after = (await get()).entries[0];
		assert.equal(after.calories, 330);
		assert.equal(after.app.labelCalories, 330);
		assert.equal(after.fibre, 4);
		assert.equal(after.name, 'Custom meal corrected');
		assert.equal(after.at, e.at);
		assert.equal(after.id, e.id);
	} finally {
		await s.close();
	}
});
