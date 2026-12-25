import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

const day = '2026-03-01';
const id = (n) => '0a1b2c3d-0000-4000-8000-' + String(n).padStart(12, '0');
const type = (suffix) => 'HKQuantityTypeIdentifier' + suffix;
const mass = {
	uuid: id(1),
	type: type('BodyMass'),
	start: '2026-03-01T06:30:00Z',
	end: '2026-03-01T06:30:00Z',
	value: 82.4,
	unit: 'kg',
	source: 'Synthetic scale',
};
const mirror = {
	uuid: id(2),
	type: type('DietaryEnergyConsumed'),
	start: '2026-02-28T23:30:00Z',
	value: 410,
	unit: 'kcal',
	syncId: 'lifeos-nutrition-X-3',
	syncVersion: 2,
	food: 'Synthetic meal',
};
const external = { ...mirror, uuid: id(3), start: '2026-03-01T12:00:00Z', value: 50, syncId: 'external-measurement', food: '' };
const workout = {
	uuid: id(4),
	type: 'HKWorkoutTypeIdentifier',
	start: '2026-03-01T17:00:00Z',
	end: '2026-03-01T18:10:00Z',
	value: 70,
	unit: 'min',
	source: 'Synthetic workout',
	detail: { activity: 'Forza', kcal: 420 },
};

async function fixture(fn) {
	const stage = await startStageWorker();
	try {
		const base = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const call = (method, ...args) =>
			stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
		const get = async (method, ...args) => {
			const response = await call(method, ...args);
			assert.equal(response.status, 200, method);
			return response.json();
		};
		await fn({ stage, call, get });
	} finally {
		await stage.close();
	}
}

test('HealthKit compatibility endpoint preserves Italy civil day, exact metadata, summary and mirror totals', async () => {
	await fixture(async ({ stage, get }) => {
		assert.deepEqual(await get('importHealthSamples', [mass, mirror, external]), { saved: 3 });
		const first = await stage.DB.prepare('SELECT * FROM web_health_samples WHERE uuid=?').bind(mass.uuid.toUpperCase()).first();
		assert.equal(first.value, 82.4);
		assert.equal(first.source, 'Synthetic scale');
		assert.equal(first.start, '2026-03-01T06:30:00.000Z');
		assert.equal(first.end, first.start);
		assert.deepEqual(await get('importHealthSamples', [mass]), { saved: 1 });
		assert.deepEqual(await stage.DB.prepare('SELECT * FROM web_health_samples WHERE uuid=?').bind(mass.uuid.toUpperCase()).first(), first);
		const stored = await stage.DB.prepare(
			'SELECT uuid,day,start,end,value,unit,sync_id,sync_version,food FROM web_health_samples WHERE uuid=?',
		)
			.bind(mirror.uuid.toUpperCase())
			.first();
		assert.deepEqual(stored, {
			uuid: mirror.uuid.toUpperCase(),
			day,
			start: '2026-02-28T23:30:00.000Z',
			end: '2026-02-28T23:30:00.000Z',
			value: 410,
			unit: 'kcal',
			sync_id: 'lifeos-nutrition-X-3',
			sync_version: 2,
			food: 'Synthetic meal',
		});
		assert.deepEqual(await get('healthSyncSummary'), {
			version: 1,
			types: [
				{ type: mass.type, count: 1, first: day, last: day },
				{ type: mirror.type, count: 2, first: day, last: day },
			],
		});
		const report = await get('listHealthDays', day, day);
		assert.equal(report.version, 1);
		assert.equal(report.days.length, 2);
		assert.deepEqual(
			report.days.find((r) => r.type === mirror.type),
			{ day, type: mirror.type, unit: 'kcal', sum: 460, min: 50, max: 410, count: 2, lifeos: 410 },
		);
		assert.deepEqual(
			report.days.find((r) => r.type === mass.type),
			{ day, type: mass.type, unit: 'kg', sum: 82.4, min: 82.4, max: 82.4, count: 1, lifeos: 0 },
		);
		assert.deepEqual(await get('listHealthDays', '2026-02-28', '2026-02-28'), { version: 1, days: [] });
	});
});

test('HealthKit compatibility endpoint preserves workout detail and digit-bearing B6/B12 types independently', async () => {
	await fixture(async ({ stage, get }) => {
		const b6 = { ...mass, uuid: id(5), type: type('DietaryVitaminB6'), value: 1.2, unit: 'mg' };
		const b12 = { ...mass, uuid: id(6), type: type('DietaryVitaminB12'), value: 2.4, unit: 'ug' };
		assert.deepEqual(await get('importHealthSamples', [workout, b6, b12]), { saved: 3 });
		const w = await get('listHealthWorkouts', day, day);
		assert.equal(w.version, 1);
		assert.deepEqual(w.workouts, [
			{
				uuid: workout.uuid.toUpperCase(),
				start: '2026-03-01T17:00:00.000Z',
				end: '2026-03-01T18:10:00.000Z',
				day,
				value: 70,
				unit: 'min',
				source: 'Synthetic workout',
				detail: { activity: 'Forza', kcal: 420 },
			},
		]);
		assert.deepEqual(await get('listHealthWorkouts', '2026-02-28', '2026-02-28'), { version: 1, workouts: [] });
		const rows = (
			await stage.DB.prepare('SELECT type,value,unit FROM web_health_samples WHERE type IN (?,?) ORDER BY type')
				.bind(b6.type, b12.type)
				.all()
		).results;
		assert.deepEqual(rows, [
			{ type: b12.type, value: 2.4, unit: 'ug' },
			{ type: b6.type, value: 1.2, unit: 'mg' },
		]);
		assert.deepEqual(await get('deleteHealthSamples', [workout.uuid]), { removed: 1 });
		assert.deepEqual(await get('importHealthSamples', [workout]), { saved: 1 });
		assert.deepEqual(await get('listHealthWorkouts', day, day), { version: 1, workouts: [] });
	});
});

test('HealthKit invalid samples and mixed invalid deletes reject atomically; valid deletes preserve tombstones', async () => {
	await fixture(async ({ stage, call, get }) => {
		assert.deepEqual(await get('importHealthSamples', [mass, mirror]), { saved: 2 });
		const before = (await stage.DB.prepare('SELECT * FROM web_health_samples ORDER BY uuid').all()).results;
		assert.deepEqual(await get('importHealthSamples', []), { saved: 0 });
		for (const payload of [[external, { ...mass, uuid: 'x' }], [external, { ...mass, type: 'DROP TABLE' }], Array(1001).fill(external)]) {
			assert.equal((await call('importHealthSamples', payload)).status, 409);
			assert.deepEqual((await stage.DB.prepare('SELECT * FROM web_health_samples ORDER BY uuid').all()).results, before);
		}
		assert.equal((await call('deleteHealthSamples', [mass.uuid, 'not-a-uuid'])).status, 409);
		assert.deepEqual((await stage.DB.prepare('SELECT * FROM web_health_samples ORDER BY uuid').all()).results, before);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM web_health_sample_tombstones').first()).n, 0);
		assert.deepEqual(await get('deleteHealthSamples', [mass.uuid]), { removed: 1 });
		assert.deepEqual(await get('importHealthSamples', [mass]), { saved: 1 });
		assert.equal(
			(await stage.DB.prepare('SELECT count(*) n FROM web_health_samples WHERE uuid=?').bind(mass.uuid.toUpperCase()).first()).n,
			0,
		);
		assert.equal(
			(await stage.DB.prepare('SELECT count(*) n FROM web_health_sample_tombstones WHERE uuid=?').bind(mass.uuid.toUpperCase()).first()).n,
			1,
		);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM web_health_samples').first()).n, 1);
		assert.deepEqual(await get('deleteHealthSamples', []), { removed: 0 });
	});
});
