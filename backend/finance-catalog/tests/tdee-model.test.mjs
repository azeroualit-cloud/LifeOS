import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateTdee, trendWeight } from '../../health/tdee-model.mjs';
const day = (i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
	rows = (slope = 0) => Array.from({ length: 15 }, (_, i) => ({ day: day(i), weight: 80 + i * slope, calories: 2200 }));
const today = day(14);
test('native default energy calibration recovers maintenance and weight loss, discloses missing days', () => {
	let r = estimateTdee(rows(), today);
	assert.ok(Math.abs(r.tdee - 2200) < 1e-8);
	assert.equal(r.days, 14);
	assert.equal(r.weighIns, 15);
	r = estimateTdee(rows(-0.04), today);
	assert.ok(Math.abs(r.tdee - 2508) < 1e-7);
	let missing = rows();
	missing[5].calories = null;
	r = estimateTdee(missing, today);
	assert.equal(r.imputedDays, 1);
	assert.equal(r.loggedDays, 13);
	assert.ok(Math.abs(r.tdee - 2200) < 1e-8);
	assert.ok(r.missingDaySensitivity > 0);
	missing[7].calories = null;
	assert.equal(estimateTdee(missing, today), null);
});
test('end at last weigh-in, exclude today for scenario, reject duplicate, smooth gap exactly', () => {
	const r = rows();
	r[14].weight = null;
	r[14].calories = 9000;
	const estimate = estimateTdee(r, today);
	assert.equal(estimate.lastDate, day(13));
	assert.equal(estimate.days, 13);
	assert.equal(estimate.averageIntake, 2200);
	assert.equal(estimateTdee([r[0], r[0]], today), null);
	const t = trendWeight([
		{ day: day(0), weight: 80 },
		{ day: day(3), weight: 85 },
	]);
	assert.ok(Math.abs(t[1].value - (80 + 5 * (1 - 0.9 ** 3))) < 1e-9);
});
test('same configurable regression model, known zero not logged food, no false estimate on insufficient coverage', () => {
	const r = rows(-0.04);
	assert.ok(
		Math.abs(estimateTdee(r, today, { days: 14, energyPerKG: 8000, maxMissingPercent: 10, slope: 'regression' }).tdee - 2520) < 1e-7,
	);
	r[0].calories = 0;
	r[1].calories = 0;
	assert.equal(estimateTdee(r, today), null);
});
