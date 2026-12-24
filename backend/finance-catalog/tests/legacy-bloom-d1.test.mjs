import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('native Bloom save accepts exact fractional revision, rejects stale content and cannot resurrect hard-deleted note', async () => {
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
		const get = async () => await (await post('/api/getBloomItem', ['note-existing'])).json();
		const v2 = await (await stage.mf.dispatchFetch(base + '/api/v2/bloom/item?id=note-existing', { headers })).json();
		const list = await (await stage.mf.dispatchFetch(base + '/api/v2/bloom', { headers })).json();
		assert.equal(
			(
				await post(
					'/api/v2/bloom/item',
					{
						requestId: '00000000-0000-4000-8000-000000000221',
						type: 'edit',
						id: 'note-existing',
						expectedToken: v2.item.token,
						title: 'Web changed',
						body: 'Body web',
						notes: 'Appunti distinti',
						url: '',
						tags: ['personal', 'unknown-tag'],
					},
					list.clientScope,
				)
			).status,
			200,
		);
		const detail = await get();
		const payload = {
			id: 'note-existing',
			kind: 'note',
			title: 'Native changed',
			text: 'Native text',
			notes: 'Appunti native',
			tagIDs: ['personal', 'unknown-tag'],
			noteFiles: [{ name: 'allegato.pdf', type: 'pdf' }],
			expectModifiedAt: detail.modifiedAt,
			modifiedAt: detail.modifiedAt,
		};
		const saved = await post('/api/saveBloomItem', [payload]);
		assert.equal(saved.status, 200);
		const receipt = await saved.json();
		assert.ok(receipt.modifiedAt > detail.modifiedAt);
		const stale = await (await post('/api/saveBloomItem', [{ ...payload, title: 'Stale overwrite' }])).json();
		assert.equal(stale.conflict, true);
		const current = await get();
		assert.equal(current.title, 'Native changed');
		assert.equal(current.notes, 'Appunti native');
		assert.equal(
			JSON.parse((await stage.DB.prepare("SELECT app FROM web_bloom_app WHERE id='note-existing'").first()).app).unknownProperty,
			'preserved',
		);
		assert.equal((await post('/api/trashBloomItem', ['note-existing', true])).status, 409);
		const trash = await post('/api/trashBloomItem', ['note-existing', true, current.token]);
		assert.equal(trash.status, 200);
		assert.equal((await post('/api/deleteBloomItem', ['note-existing', (await trash.json()).token])).status, 200);
		const resurrect = await post('/api/saveBloomItem', [{ ...payload, expectModifiedAt: undefined, modifiedAt: Date.now() / 1000 + 1 }]);
		assert.equal(resurrect.status, 200);
		assert.equal((await resurrect.json()).conflict, true);
		assert.equal(await stage.DB.prepare("SELECT id FROM web_bloom_items WHERE id='note-existing'").first(), null);
		assert.equal(
			(await post('/api/importBloom', [{ items: [{ ...payload, modifiedAt: Date.now() / 1000 + 2 }], collections: [] }])).status,
			409,
		);
		assert.equal(await stage.DB.prepare("SELECT id FROM web_bloom_items WHERE id='note-existing'").first(), null);
	} finally {
		await stage.close();
	}
});
test('native Bloom cannot use a future timestamp or blind destructive action to override a newer web note', async () => {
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
		const old = await (await post('/api/getBloomItem', ['note-existing'])).json();
		const blind = await (
			await post('/api/saveBloomItem', [
				{ id: 'note-existing', kind: 'note', title: 'Blind overwrite', text: 'Stale text', modifiedAt: Date.now() / 1000 + 100 },
			])
		).json();
		assert.equal(blind.conflict, true);
		assert.equal(typeof old.token, 'string');
		assert.equal((await post('/api/trashBloomItem', ['note-existing', true])).status, 409);
		const current = await (await post('/api/getBloomItem', ['note-existing'])).json();
		const trash = await post('/api/trashBloomItem', ['note-existing', true, current.token]);
		assert.equal(trash.status, 200);
		const trashed = await trash.json();
		assert.equal(typeof trashed.token, 'string');
		assert.notEqual(trashed.token, current.token);
		assert.equal((await post('/api/deleteBloomItem', ['note-existing', current.token])).status, 409);
		assert.equal((await post('/api/deleteBloomItem', ['note-existing', trashed.token])).status, 200);
	} finally {
		await stage.close();
	}
});
