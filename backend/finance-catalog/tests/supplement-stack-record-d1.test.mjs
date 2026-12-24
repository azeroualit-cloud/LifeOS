import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('recording a supplement stack is atomic, retry-safe, and shares exact capsule totals with native', async () => {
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
		const food = {
			name: 'Synthetic supplement',
			family: 'supplement',
			measurementBasis: 'g',
			nutritionNotDeclared: true,
			calories: 0,
			protein: 0,
			carbohydrate: 0,
			fat: 0,
			fibre: null,
			supplementUnit: 'capsule',
		};
		const m = { ...food, id: 'stack-mg', name: 'Magnesium', nutrientValues: { magnesium: { amount: 3500 } } };
		const k = { ...food, id: 'stack-k', name: 'Potassium', nutrientValues: { potassium: { amount: 10500 } } };
		for (const f of [m, k]) assert.equal((await post('/api/saveFood', [f])).status, 200);
		const stack = {
			id: 'stack-record',
			name: 'Morning',
			items: [
				{ foodID: m.id, name: m.name, quantity: 2 },
				{ foodID: k.id, name: k.name, quantity: 1 },
			],
		};
		assert.equal((await post('/api/saveSettings', ['supplement-stacks', { stacks: [stack] }, Date.now() - 50])).status, 200);
		const state = await get('/api/v2/nutrition/stacks');
		const mf = (await get('/api/v2/nutrition/foods?id=' + m.id)).food;
		const kf = (await get('/api/v2/nutrition/foods?id=' + k.id)).food;
		const day = '2026-12-21',
			path = '/api/v2/nutrition/stacks/record';
		const command = {
			requestId: '00000000-0000-4000-8000-000000000271',
			stackId: stack.id,
			expectedToken: state.token,
			foodTokens: { [m.id]: mf.token, [k.id]: kf.token },
			day,
			time: '09:30',
		};
		const run = (body) => post(path, body, state.clientScope);
		const diary = () => get('/api/v2/nutrition/day?day=' + day);
		await stage.DB.prepare(
			"CREATE TRIGGER reject_second_stack_item BEFORE INSERT ON web_food_diary WHEN NEW.name='Potassium' BEGIN SELECT RAISE(ABORT,'synthetic stack failure'); END",
		).run();
		const failure = await run(command);
		assert.equal(failure.status, 503);
		assert.equal((await diary()).entries.length, 0);
		await stage.DB.prepare('DROP TRIGGER reject_second_stack_item').run();
		const saved = await run(command);
		assert.equal(saved.status, 200);
		const receipt = await saved.json();
		assert.equal(receipt.ids.length, 2);
		const retry = await run(command);
		assert.equal(retry.status, 200);
		assert.deepEqual(await retry.json(), receipt);
		assert.equal((await run({ ...command, time: '10:00' })).status, 409);
		const d = await diary();
		assert.equal(d.entries.length, 2);
		assert.ok(d.entries.every((x) => x.kind === 'supplement'));
		assert.equal(d.nutrients.find((x) => x.key === 'magnesium').amount, 70);
		assert.equal(d.nutrients.find((x) => x.key === 'potassium').amount, 105);
		const native = await (await post('/api/listFoodDiaryDays', [day, day])).json();
		assert.equal(native.entries.length, 2);
		assert.equal(native.entries.find((x) => x.app.foodID === m.id).app.nutrientValues.magnesium.amount, 70);
		const stale = {
			...command,
			requestId: '00000000-0000-4000-8000-000000000272',
			foodTokens: { ...command.foodTokens, [k.id]: '0'.repeat(64) },
		};
		assert.equal((await run(stale)).status, 409);
		assert.equal((await diary()).entries.length, 2);
	} finally {
		await stage.close();
	}
});
