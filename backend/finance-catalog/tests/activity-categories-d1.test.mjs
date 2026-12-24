import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('activities categories keep stable keys, rename and reorder use catalog CAS, delete moves tasks and events once', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = async () => (await s.mf.dispatchFetch(base + '/api/v2/activities?month=2026-10', { headers })).json();
		const post = (path, input, scope) =>
			s.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const a = await get();
		assert.equal(typeof a.categoryToken, 'string');
		const add = { type: 'category_create', requestId: 'synthetic-category-create-1', expectedToken: a.categoryToken, label: 'Personale' };
		assert.equal((await post('/api/v2/activities', add, a.clientScope)).status, 200);
		assert.equal((await post('/api/v2/activities', add, a.clientScope)).status, 200);
		let b = await get();
		const key = b.categories.find((x) => x.label === 'Personale').key;
		await s.DB.prepare('UPDATE os_tasks SET list_kind=? WHERE id=1').bind(key).run();
		await s.DB.prepare("INSERT INTO os_activity_identity(uid,kind,source_id,metadata) VALUES('event:1','event',1,?)")
			.bind(JSON.stringify({ list_kind: key, unknown: 'keep' }))
			.run();
		const rename = {
			type: 'category_rename',
			requestId: 'synthetic-category-rename-1',
			expectedToken: b.categoryToken,
			key,
			label: 'Casa',
		};
		assert.equal((await post('/api/v2/activities', rename, a.clientScope)).status, 200);
		b = await get();
		assert.equal(b.tasks[0].category, key);
		assert.equal(b.categories.find((c) => c.key === key).label, 'Casa');
		const stale = {
			type: 'category_reorder',
			requestId: 'synthetic-category-order-old',
			expectedToken: a.categoryToken,
			keys: [key, 'action', 'wishlist'],
		};
		assert.equal((await post('/api/v2/activities', stale, a.clientScope)).status, 409);
		assert.equal(
			(
				await post(
					'/api/v2/activities',
					{ ...stale, requestId: 'synthetic-category-order-new', expectedToken: b.categoryToken },
					a.clientScope,
				)
			).status,
			200,
		);
		b = await get();
		assert.equal(b.categories[0].key, key);
		const del = {
			type: 'category_delete',
			requestId: 'synthetic-category-remove-1',
			expectedToken: b.categoryToken,
			key,
			destination: 'wishlist',
		};
		assert.equal((await post('/api/v2/activities', del, a.clientScope)).status, 200);
		assert.equal((await post('/api/v2/activities', del, a.clientScope)).status, 200);
		b = await get();
		assert.equal(
			b.categories.some((c) => c.key === key),
			false,
		);
		assert.equal(b.tasks[0].category, 'wishlist');
		const metadata = JSON.parse((await s.DB.prepare("SELECT metadata FROM os_activity_identity WHERE uid='event:1'").first()).metadata);
		assert.equal(metadata.list_kind, 'wishlist');
		assert.equal(metadata.unknown, 'keep');
		const legacy = await (await post('/api/getLifeData', ['2026-10'])).json();
		assert.ok(legacy.categories.every((c) => c.key !== key));
		assert.equal(legacy.tasks[0].list_kind, 'wishlist');
	} finally {
		await s.close();
	}
});
