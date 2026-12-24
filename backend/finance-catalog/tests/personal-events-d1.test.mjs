import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('calendar personal events expose counts by default, reveal only explicitly selected month, preserve same legacy event identity', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, args) => stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		await post('applyEventOps', [
			[
				{
					op: 'add',
					entry: { id: 'personal-visible', day: '2026-10-12', type: 'incontro', people: ['Persona sintetica'], note: 'Note sintetiche' },
				},
				{ op: 'add', entry: { id: 'personal-other-month', day: '2026-09-10', type: 'incontro', people: ['Altra persona'] } },
			],
		]);
		const basePath = '/api/v2/personal-events?month=2026-10';
		const counts = await stage.mf.dispatchFetch(base + basePath, { headers });
		assert.equal(counts.status, 200);
		const summary = await counts.json();
		assert.deepEqual(summary.days, [{ day: '2026-10-12', count: 1 }]);
		assert.ok(!JSON.stringify(summary).includes('Persona sintetica'));
		assert.ok(!JSON.stringify(summary).includes('Note sintetiche'));
		const revealed = await (await stage.mf.dispatchFetch(base + basePath + '&reveal=1', { headers })).json();
		assert.equal(revealed.entries[0].id, 'personal-visible');
		assert.equal(revealed.entries[0].people[0], 'Persona sintetica');
		assert.ok(!JSON.stringify(revealed).includes('Altra persona'));
	} finally {
		await stage.close();
	}
});
test('web personal event command is idempotent and does not overwrite intervening legacy edit', async () => {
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
		const path = '/api/v2/personal-events?month=2026-10&reveal=1',
			get = async () => await (await stage.mf.dispatchFetch(base + path, { headers })).json();
		const before = await get();
		const cmd = {
			requestId: 'web-personal-test-01',
			type: 'add',
			expectedToken: before.expectedToken,
			entry: { day: '2026-10-12', type: 'incontro', people: ['Persona sintetica'], note: 'Originale' },
		};
		assert.equal((await post(path, cmd, before.clientScope)).status, 200);
		let after = await get();
		assert.equal(after.entries[0].id, cmd.requestId);
		const oldNative = await (await post('/api/getSettings', ['private-log'])).json();
		const nativeOps = [{ op: 'update', id: cmd.requestId, patch: { note: 'Native change' } }];
		assert.equal((await post('/api/applyEventOps', [nativeOps])).status, 409);
		const nativeProof = { requestId: 'native-private-edit', expectedToken: oldNative.token };
		const legacy = await post('/api/applyEventOps', [nativeOps, nativeProof]);
		assert.equal((await post('/api/applyEventOps', [nativeOps, nativeProof])).status, 200);
		assert.equal(legacy.status, 200);
		assert.equal((await post(path, cmd, before.clientScope)).status, 200);
		assert.equal((await get()).entries[0].note, 'Native change');
		assert.equal(
			(
				await post(
					path,
					{
						requestId: 'stale-personal-02',
						type: 'update',
						id: cmd.requestId,
						expectedToken: after.expectedToken,
						patch: { note: 'stale' },
					},
					after.clientScope,
				)
			).status,
			409,
		);
		after = await get();
		assert.equal(
			(
				await post(
					path,
					{ requestId: 'web-personal-03', type: 'update', id: cmd.requestId, expectedToken: after.expectedToken, patch: { time: '20:30' } },
					after.clientScope,
				)
			).status,
			200,
		);
		after = await get();
		assert.equal(after.entries[0].note, 'Native change');
		assert.equal(after.entries[0].time, '20:30');
	} finally {
		await stage.close();
	}
});
test('personal type rename and archiving are atomic across legacy event/type documents and never delete history', async () => {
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
		const path = '/api/v2/personal-events?month=2026-10&reveal=1',
			get = async () => await (await stage.mf.dispatchFetch(base + path, { headers })).json();
		assert.equal(
			(
				await post('/api/applyTypeOps', [
					[
						{ op: 'upsertType', type: { id: 'custom', name: 'Custom', people: 'optional', fields: [] } },
						{ op: 'addPeople', names: ['Persona A'] },
					],
					{ requestId: 'native-type-fixture', expectedTypeToken: (await get()).expectedTypeToken },
				])
			).status,
			200,
		);
		assert.equal(
			(
				await post('/api/applyEventOps', [
					[{ op: 'add', entry: { id: 'entry1', day: '2026-10-12', type: 'custom', people: ['Persona A'] } }],
				])
			).status,
			200,
		);
		let d = await get();
		const rename = {
			requestId: 'type-rename-01',
			type: 'type_ops',
			expectedTypeToken: d.expectedTypeToken,
			ops: [{ op: 'renamePerson', from: 'Persona A', to: 'Persona B' }],
		};
		await stage.DB.prepare(
			"CREATE TRIGGER test_personal_rollback BEFORE UPDATE ON web_settings WHEN NEW.key='event-types' BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;",
		).run();
		assert.equal((await post(path, rename, d.clientScope)).status, 409);
		assert.equal((await get()).entries[0].people[0], 'Persona A');
		assert.equal((await get()).types.people[0].name, 'Persona A');
		await stage.DB.prepare('DROP TRIGGER test_personal_rollback').run();
		assert.equal((await post(path, rename, d.clientScope)).status, 200);
		assert.equal((await post(path, rename, d.clientScope)).status, 200);
		d = await get();
		assert.equal(d.entries[0].people[0], 'Persona B');
		assert.equal(d.types.people[0].name, 'Persona B');
		assert.equal(
			(
				await post(
					path,
					{
						requestId: 'type-archive-02',
						type: 'type_ops',
						expectedTypeToken: d.expectedTypeToken,
						ops: [{ op: 'removeType', id: 'custom' }],
					},
					d.clientScope,
				)
			).status,
			200,
		);
		d = await get();
		assert.equal(d.types.types[0].archived, true);
		assert.equal(d.entries[0].id, 'entry1');
	} finally {
		await stage.close();
	}
});
test('legacy personal event retries cannot overwrite a newer edit or resurrect a deleted encounter', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (method, args) => stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		const entry = { id: 'legacy-personal-retry', day: '2026-10-12', type: 'incontro', people: ['Persona'], note: 'Original' };
		const add = () => post('applyEventOps', [[{ op: 'add', entry }]]);
		assert.equal((await add()).status, 200);
		const get = async () => await (await post('getSettings', ['private-log'])).json();
		const initial = await get(),
			update = [{ op: 'update', id: entry.id, patch: { note: 'Newer note' } }],
			proof = { requestId: 'native-private-edit-01', expectedToken: initial.token };
		assert.equal((await post('applyEventOps', [update, proof])).status, 200);
		assert.equal(
			(
				await post('applyEventOps', [
					[{ op: 'update', id: entry.id, patch: { note: 'Stale note' } }],
					{ requestId: 'native-stale-01', expectedToken: initial.token },
				])
			).status,
			409,
		);
		assert.equal((await post('applyEventOps', [update, proof])).status, 200);
		assert.equal((await add()).status, 200);
		assert.equal((await get()).doc.entries[0].note, 'Newer note');
		assert.equal((await post('applyEventOps', [[{ op: 'add', entry: { ...entry, note: 'Different duplicate' } }]])).status, 409);
		assert.equal(
			(await post('applyEventOps', [[{ op: 'remove', id: entry.id }], { requestId: 'native-stale-delete', expectedToken: initial.token }]))
				.status,
			409,
		);
		const fresh = await get(),
			remove = { requestId: 'native-remove-good', expectedToken: fresh.token };
		assert.equal((await post('applyEventOps', [[{ op: 'remove', id: entry.id }], remove])).status, 200);
		assert.equal((await post('applyEventOps', [[{ op: 'remove', id: entry.id }], remove])).status, 200);
		assert.equal((await add()).status, 409);
		assert.deepEqual((await get()).doc.entries, []);
	} finally {
		await stage.close();
	}
});

test('private revisions are scoped even when empty documents match', async () => {
	const { personalToken, typeToken } = await import('../../personal-events/write.mjs');
	assert.notEqual(await personalToken(undefined, 'dataset-A'), await personalToken(undefined, 'dataset-B'));
	assert.notEqual(await typeToken(undefined, undefined, 'dataset-A'), await typeToken(undefined, undefined, 'dataset-B'));
});
