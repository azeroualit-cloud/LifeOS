import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('native supplement stacks share a versioned web document; concurrent stale writes cannot replace it', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost';
		const headers = {
			authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
			origin: base,
			'content-type': 'application/json',
		};
		const get = async () => stage.mf.dispatchFetch(base + '/api/v2/nutrition/stacks', { headers });
		const post = (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const stack = { id: 'stack-morning', name: 'Morning', items: [{ foodID: 'test-magnesium', name: 'Magnesium', quantity: 2 }] };
		const initial = { stacks: [stack], futureField: { keep: true } };
		const stamp = Date.now() - 100;
		const first = await post('/api/saveSettings', ['supplement-stacks', initial, stamp]);
		assert.equal(first.status, 200);
		assert.equal((await first.json()).saved, true);
		const read = await get();
		assert.equal(read.status, 200);
		const before = await read.json();
		assert.deepEqual(before.stacks, [stack]);
		assert.equal(typeof before.token, 'string');
		const changed = { ...stack, items: [{ ...stack.items[0], quantity: 3 }] };
		const cmd = { expectedToken: before.token, stacks: [changed] };
		const saved = await post('/api/v2/nutrition/stacks', cmd, before.clientScope);
		assert.equal(saved.status, 200);
		assert.equal((await post('/api/v2/nutrition/stacks', cmd, before.clientScope)).status, 200, 'identical retry');
		const received = await (await post('/api/getSettings', ['supplement-stacks'])).json();
		assert.deepEqual(received.doc, { stacks: [changed], futureField: { keep: true } });
		assert.equal((await post('/api/v2/nutrition/stacks', { ...cmd, stacks: [] }, before.clientScope)).status, 409);
		assert.equal(
			(await post('/api/saveSettings', ['supplement-stacks', initial, Date.now() + 1])).status,
			409,
			'old blind write fails closed',
		);
		assert.equal(
			(
				await post(
					'/api/v2/nutrition/stacks',
					{ expectedToken: (await (await get()).json()).token, stacks: [{ ...changed, items: [{ ...changed.items[0], quantity: -1 }] }] },
					before.clientScope,
				)
			).status,
			400,
		);
		assert.deepEqual((await (await get()).json()).stacks, [changed]);
		const nativeChanged = { ...changed, name: 'Night' };
		const updated = await post('/api/saveSettings', [
			'supplement-stacks',
			{ stacks: [nativeChanged] },
			Math.max(received.modified + 1, Date.now()),
			received.token,
		]);
		assert.equal(updated.status, 200);
		assert.deepEqual((await updated.json()).doc, { stacks: [nativeChanged], futureField: { keep: true } });
		const fresh = await (await get()).json();
		const [a, b] = await Promise.all(
			['One', 'Two'].map((name) =>
				post('/api/v2/nutrition/stacks', { expectedToken: fresh.token, stacks: [{ ...nativeChanged, name }] }, fresh.clientScope),
			),
		);
		assert.deepEqual([a.status, b.status].sort(), [200, 409]);
		const winner = a.status === 200 ? 'One' : 'Two';
		assert.equal((await (await get()).json()).stacks[0].name, winner);
	} finally {
		await stage.close();
	}
});
test('versioned stack writes use server revision and time rather than phone wall-clock', async () => {
	const stage = await startStageWorker();
	try {
		const origin = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin,
				'content-type': 'application/json',
				'x-lifeos-plans-version': '2',
			};
		const post = async (args) =>
			stage.mf.dispatchFetch(origin + '/api/saveSettings', { method: 'POST', headers, body: JSON.stringify(args) });
		const stack = { id: 's', name: 'Morning', items: [{ foodID: 'fixture', name: 'Mg', quantity: 2 }] };
		const initial = await post(['supplement-stacks', { stacks: [stack] }, Date.now() - 1]);
		assert.equal(initial.status, 200);
		const old = await initial.json(),
			changed = { ...stack, items: [{ ...stack.items[0], quantity: 3 }] };
		const answer = await post(['supplement-stacks', { stacks: [changed] }, 1, old.token]);
		assert.equal(answer.status, 200);
		const next = await answer.json();
		assert.equal(next.saved, true);
		assert.ok(next.modified > old.modified);
		assert.deepEqual(next.doc.stacks, [changed]);
		assert.equal((await post(['supplement-stacks', { stacks: [stack] }, Date.now() + 1000, old.token])).status, 409);
	} finally {
		await stage.close();
	}
});
