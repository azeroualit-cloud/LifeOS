import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import { previousMonth } from '../domain/trends.mjs';

test('budget estimates are dynamic by category and effective month; historical budget and stale commands remain safe', async () => {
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
		const current = romeDay().slice(0, 7),
			past = previousMonth(current),
			next = previousMonth(current, -1);
		const path = '/api/v2/finance/budget-settings',
			res = await get(path);
		assert.equal(res.status, 200);
		const old = await res.json();
		const change = {
			requestId: 'budget-estimate-rent-1',
			expectedRevision: old.profileRevision,
			catalogRevision: old.catalogRevision,
			categoryId: 'rent',
			fromMonth: current,
			estimateCents: 60000,
		};
		assert.equal((await post(path, { ...change, fromMonth: past }, old.clientScope)).status, 400);
		assert.equal((await post(path, change, old.clientScope)).status, 200);
		assert.equal((await post(path, change, old.clientScope)).status, 200);
		assert.equal((await post(path, { ...change, estimateCents: 70000 }, old.clientScope)).status, 409);
		const settings = await (await get(path)).json();
		assert.equal(settings.profileRevision, old.profileRevision + 1);
		assert.equal((await post(path, { ...change, requestId: 'budget-stale-rent', estimateCents: 70000 }, old.clientScope)).status, 409);
		const budget = async (m) => (await (await get('/api/v2/finance/budget?month=' + m)).json()).breakdown;
		const rent = (rows) => rows.find((r) => r.kind === 'fixed' && r.categoryId === 'rent').cents;
		assert.equal(rent(await budget(past)), 50000);
		assert.equal(rent(await budget(current)), 60000);
		assert.equal(rent(await budget(next)), 60000);
		const water = {
			...change,
			requestId: 'budget-estimate-water-1',
			expectedRevision: settings.profileRevision,
			categoryId: 'water',
			estimateCents: 6500,
		};
		assert.equal((await post(path, water, old.clientScope)).status, 200);
		assert.equal((await budget(past)).find((r) => r.kind === 'fixed' && r.categoryId === 'water').cents, 5000);
		assert.equal((await budget(current)).find((r) => r.kind === 'fixed' && r.categoryId === 'water').cents, 6500);
		const newest = await (await get(path)).json();
		const made = {
			...change,
			requestId: 'budget-estimate-new-category',
			expectedRevision: newest.profileRevision,
			categoryId: 'objects',
			estimateCents: 1234,
		};
		assert.equal((await post(path, made, newest.clientScope)).status, 200);
		assert.equal(
			(await budget(past)).some((r) => r.kind === 'fixed' && r.categoryId === 'objects'),
			false,
		);
		assert.equal((await budget(current)).find((r) => r.kind === 'fixed' && r.categoryId === 'objects').cents, 1234);
		const catalog = await (await get('/api/v2/finance/catalog')).json();
		assert.equal(
			(
				await post(
					'/api/v2/finance/catalog',
					{
						requestId: 'budget-archive-objects',
						expectedRevision: catalog.revision,
						command: { type: 'archive', id: 'objects', redirectTo: 'service' },
					},
					catalog.clientScope,
				)
			).status,
			200,
		);
		const archived = await (await get(path)).json();
		assert.equal(archived.categories.find((c) => c.id === 'objects').editable, true);
		const stop = {
			...made,
			requestId: 'budget-retire-objects',
			expectedRevision: archived.profileRevision,
			catalogRevision: archived.catalogRevision,
			fromMonth: next,
			estimateCents: 0,
		};
		assert.equal((await post(path, { ...stop, estimateCents: 1000 }, archived.clientScope)).status, 409);
		assert.equal((await post(path, stop, archived.clientScope)).status, 200);
		assert.equal((await budget(current)).find((r) => r.kind === 'fixed' && r.categoryId === 'objects').cents, 1234);
		assert.equal(
			(await budget(next)).some((r) => r.kind === 'fixed' && r.categoryId === 'objects' && r.cents !== 0),
			false,
		);
		assert.equal((await post('/api/saveEstimate', ['Affitto', 700])).status, 409);
	} finally {
		await stage.close();
	}
});
