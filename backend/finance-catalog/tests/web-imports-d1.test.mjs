import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('web imports use stable identity, no overwrites, Bloom attachment contents never stored', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			},
			get = async (path) => await (await s.mf.dispatchFetch(base + path, { headers })).json(),
			post = (path, input, scope) =>
				s.mf.dispatchFetch(base + path, { method: 'POST', headers: { ...headers, 'x-lifeos-scope': scope }, body: JSON.stringify(input) });
		const foods = await get('/api/v2/nutrition/foods'),
			food = {
				name: 'Import yogurt',
				brand: 'Example',
				family: 'dairy',
				basis: 'g',
				kcal: 60,
				protein: 10,
				carbs: 4,
				fat: 0,
				fibre: 0,
				micro: { calcium: 110 },
				aliases: [],
			};
		assert.equal((await post('/api/v2/nutrition/import', [food], foods.clientScope)).status, 200);
		assert.equal((await post('/api/v2/nutrition/import', [food], foods.clientScope)).status, 200);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM web_foods WHERE name='Import yogurt'").first()).n, 1);
		assert.equal((await post('/api/v2/nutrition/import', [{ ...food, kcal: 70 }], foods.clientScope)).status, 409);
		const b = await get('/api/v2/bloom'),
			item = {
				id: 'import-private-note',
				kind: 'note',
				title: 'Imported note',
				text: 'Original text',
				notes: 'Original appunti',
				modifiedAt: 1797900000,
				tagIDs: ['personal'],
				data: 'SECRET_BYTES',
				noteFiles: [{ name: 'Report.pdf', type: 'pdf', data: 'SECRET_ATTACHMENT' }],
			};
		const payload = { collections: [], items: [item] };
		assert.equal((await post('/api/v2/bloom/import', payload, b.clientScope)).status, 200);
		assert.equal((await post('/api/v2/bloom/import', payload, b.clientScope)).status, 200);
		const row = await s.DB.prepare(
			"SELECT i.body,i.notes,i.files,a.app FROM web_bloom_items i JOIN web_bloom_app a ON a.id=i.id WHERE i.id='import-private-note'",
		).first();
		assert.equal(row.body, 'Original text');
		assert.equal(row.notes, 'Original appunti');
		assert.deepEqual(JSON.parse(row.files), [{ name: 'Report.pdf', type: 'pdf' }]);
		assert.doesNotMatch(row.app, /SECRET/);
		assert.equal((await post('/api/v2/bloom/import', { items: [{ ...item, text: 'Different text' }] }, b.clientScope)).status, 409);
	} finally {
		await s.close();
	}
});
