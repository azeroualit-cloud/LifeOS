import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastScenario } from '../../finance-overview/forecast-scenario.mjs';
const settings = { saving: 200, horizon: 6, b13: true, b14: false, a13: 1000, a14: null, from: null };
const input = {
	startingCents: 100000,
	today: '2026-10-24',
	settings,
	history: [],
	payments: [
		{ month: '2026-11', cents: 15000 },
		{ month: '2026-12', cents: 5000 },
	],
	scheduleComplete: true,
};
test('scenario uses exact cents, future months, declared ordinary savings and scheduled obligations once', () => {
	const r = forecastScenario(input);
	assert.equal(r.status, 'available');
	assert.equal(r.basis, 'manual');
	assert.equal(r.points.length, 6);
	assert.deepEqual(r.points.slice(0, 2), [
		{ month: '2026-11', balanceCents: 105000, savingCents: 20000, bonusCents: 0, paymentCents: 15000 },
		{ month: '2026-12', balanceCents: 220000, savingCents: 20000, bonusCents: 100000, paymentCents: 5000 },
	]);
	assert.equal(r.points.at(-1).month, '2027-04');
});
test('unknown balances, incomplete schedule and unknown enabled bonus are not zero', () => {
	for (const [patch, reason] of [
		[{ startingCents: null }, 'balance'],
		[{ scheduleComplete: false }, 'schedule'],
		[{ settings: { ...settings, a13: null } }, 'bonus13'],
	]) {
		const r = forecastScenario({ ...input, ...patch });
		assert.equal(r.status, 'unavailable');
		assert.ok(r.reasons.includes(reason));
		assert.deepEqual(r.points, []);
	}
});
test('automatic savings excludes seasonal bonus months, unknown months, and pre-selected history; zero is a known observation', () => {
	const history = [
		{ month: '2026-04', observed: true, ordinaryNet: 900 },
		{ month: '2026-05', observed: true, ordinaryNet: 0 },
		{ month: '2026-06', observed: true, ordinaryNet: 1800 },
		{ month: '2026-07', observed: true, ordinaryNet: 1500 },
		{ month: '2026-08', observed: false, ordinaryNet: 0 },
		{ month: '2026-09', observed: true, ordinaryNet: 200 },
	];
	const r = forecastScenario({ ...input, settings: { ...settings, saving: null, from: '2026-05' }, history });
	assert.equal(r.status, 'available');
	assert.equal(r.basis, 'observed-median');
	assert.equal(r.sampleCount, 2);
	assert.equal(r.savingCents, 10000);
	assert.equal(r.points[0].balanceCents, 95000);
	assert.deepEqual(forecastScenario({ ...input, settings: { ...settings, saving: null, from: '2026-09' }, history }).reasons, ['history']);
});
