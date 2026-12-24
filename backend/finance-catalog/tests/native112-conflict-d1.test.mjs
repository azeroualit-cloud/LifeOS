import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
const food = {
	id: 'native112-food',
	name: 'Synthetic food',
	family: 'supplement',
	measurementBasis: 'g',
	nutritionNotDeclared: true,
	calories: 0,
	protein: 0,
	carbohydrate: 0,
	fat: 0,
	fibre: null,
	supplementUnit: 'capsule',
	nutrientValues: { magnesium: { amount: 3500 } },
};
test('IPA112 cookie and plans v2 header: unsafe old food edit/delete remain retryable and never overwrite web', async () => {
	const stage = await startStageWorker();
	try {
		const origin = 'https://localhost',
			baseHeaders = { origin, 'content-type': 'application/json', 'x-lifeos-plans-version': '2' };
		const login = await stage.mf.dispatchFetch(origin + '/auth/login', {
			method: 'POST',
			headers: baseHeaders,
			body: JSON.stringify({ user: 'nas', password: stage.password }),
		});
		assert.equal(login.status, 200);
		assert.match(login.headers.get('set-cookie'), /; Secure;/);
		const cookie = login.headers.get('set-cookie').split(';')[0];
		const headers = { ...baseHeaders, cookie };
		const post = (path, input, extra = {}) =>
			stage.mf.dispatchFetch(origin + path, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(input) });
		assert.equal((await post('/api/saveFood', [food])).status, 200);
		const cat = await (await stage.mf.dispatchFetch(origin + '/api/v2/nutrition/foods?id=' + food.id, { headers })).json();
		const current = cat.food ?? cat.foods[0];
		const command = {
			requestId: '00000000-0000-4000-8000-000000000941',
			type: 'edit',
			id: food.id,
			expectedToken: current.token,
			food: { ...food, name: 'Web confirmed' },
		};
		assert.equal((await post('/api/v2/nutrition/foods', command, { 'x-lifeos-scope': cat.clientScope })).status, 200);
		// NativeOnlineSync.syncFoods discards NativeRequestRejected; 503 is NativeServerUnavailable (retains local draft).
		for (const [path, input] of [
			['/api/saveFood', [food]],
			['/api/deleteFood', [food.id]],
		]) {
			const refused = await post(path, input);
			assert.equal(refused.status, 503, path);
			assert.match((await refused.json()).error, /client.*revision/i);
		}
		assert.equal((await stage.DB.prepare('SELECT name FROM web_foods WHERE id=?').bind(food.id).first()).name, 'Web confirmed');
		const nativeRead = await (await post('/api/listFoodChanges', [null])).json();
		assert.equal(nativeRead.foods.find((f) => f.id === food.id).name, 'Web confirmed');
	} finally {
		await stage.close();
	}
});
