import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weightForecast } from '../../health/weight-forecast.mjs';
const estimate = { tdee: 2500, startWeight: 80, lastDate: '2026-10-24', energyPerKG: 7700 };
test('native analytic weight scenario maintains baseline and converges, civil-day DST correctly', () => {
	const maintenance = weightForecast(estimate, 2500, 8);
	assert.equal(maintenance.length, 57);
	assert.ok(maintenance.every((p) => p.value === 80));
	const deficit = weightForecast(estimate, 2100, 8);
	assert.equal(deficit[0].value, 80);
	assert.equal(deficit[1].day, '2026-10-25');
	assert.ok(deficit.at(-1).value > 80 - (400 * 56) / 7700);
	assert.ok(deficit.slice(1).every((p, i) => p.value < deficit[i].value));
	assert.ok(weightForecast(estimate, 2800, 8).at(-1).value > 80);
	assert.deepEqual(weightForecast(estimate, NaN, 8), []);
	assert.deepEqual(weightForecast(estimate, 2100, 27), []);
});
