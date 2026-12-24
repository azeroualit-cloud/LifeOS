import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('category usage uses immutable ledger labels and canonical IDs, exposes unresolved history without writing', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => stage.mf.dispatchFetch(base + path, { headers });
		const post = (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		await stage.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(2,'Legacy unknown',-12,'2026-10-16','Trade Republic','Eseguito','Spesa')",
		).run();
		const cat = await (await get('/api/v2/finance/catalog')).json();
		assert.equal(
			(
				await post(
					'/api/v2/finance/catalog',
					{
						requestId: 'usage-rename-fuel',
						expectedRevision: cat.revision,
						command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
					},
					cat.clientScope,
				)
			).status,
			200,
		);
		const path = '/api/v2/finance/catalog/usage',
			response = await get(path);
		assert.equal(response.status, 200);
		const data = await response.json();
		assert.deepEqual(
			data.rows.find((r) => r.categoryId === 'fuel'),
			{ categoryId: 'fuel', shown: 'Carburante', raw: 'Benzina', type: 'Spesa', n: 1, first: '2026-10-15', last: '2026-10-15' },
		);
		assert.deepEqual(
			data.rows.find((r) => r.categoryId === null),
			{ categoryId: null, shown: 'Non riconciliata', raw: 'Legacy unknown', type: 'Spesa', n: 1, first: '2026-10-16', last: '2026-10-16' },
		);
		const legacy = await post('/api/getFinanceCategoryUsage', []);
		assert.equal(legacy.status, 200);
		assert.deepEqual((await legacy.json()).rows, data.rows);
		assert.equal((await stage.DB.prepare('SELECT category FROM movements WHERE source_row=1').first()).category, 'Benzina');
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM finance_movement_category_v2').first()).n, 1);
	} finally {
		await stage.close();
	}
});
