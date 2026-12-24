import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('HealthKit UUID is immutable and a deleted sample cannot be resurrected by a delayed import', async () => {
	const s = await startStageWorker();
	try {
		const base = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const post = (path, input) => s.mf.dispatchFetch(base + '/api/' + path, { method: 'POST', headers, body: JSON.stringify([input]) });
		const a = {
			uuid: '00000000-0000-4000-8000-000000000001',
			type: 'HKQuantityTypeIdentifierBodyMass',
			start: '2026-10-12T08:00:00Z',
			end: '2026-10-12T08:00:00Z',
			value: 80,
			unit: 'kg',
			source: 'Synthetic',
		};
		const b = { ...a, uuid: '00000000-0000-4000-8000-000000000002' };
		assert.equal((await post('importHealthSamples', [a])).status, 200);
		const original = await s.DB.prepare('SELECT value,received FROM web_health_samples WHERE uuid=?').bind(a.uuid.toUpperCase()).first();
		assert.equal((await post('importHealthSamples', [a])).status, 200);
		assert.deepEqual(
			await s.DB.prepare('SELECT value,received FROM web_health_samples WHERE uuid=?').bind(a.uuid.toUpperCase()).first(),
			original,
		);
		assert.equal((await post('importHealthSamples', [b, { ...a, value: 81 }])).status, 409);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM web_health_samples').first()).n, 1);
		assert.equal((await post('deleteHealthSamples', [a.uuid])).status, 200);
		assert.equal((await post('importHealthSamples', [a])).status, 200);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM web_health_samples').first()).n, 0);
		await Promise.all([post('deleteHealthSamples', [b.uuid]), post('importHealthSamples', [b])]);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM web_health_samples').first()).n, 0);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM web_health_sample_tombstones').first()).n, 2);
	} finally {
		await s.close();
	}
});
