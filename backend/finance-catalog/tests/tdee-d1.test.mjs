import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';
test('TDEE from synced HealthKit data uses native model, shared criteria CAS, and missing observations stay unavailable', async () => {
	const s = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			},
			today = romeDay(),
			start = Date.parse(today + 'T12:00:00Z') - 14 * 86400000;
		const get = () => s.mf.dispatchFetch(base + '/api/v2/health/tdee?day=' + today, { headers });
		const post = (input, scope) =>
			s.mf.dispatchFetch(base + '/api/v2/health/tdee', {
				method: 'POST',
				headers: { ...headers, 'x-lifeos-scope': scope },
				body: JSON.stringify(input),
			});
		const empty = await get();
		assert.equal(empty.status, 200);
		assert.equal((await empty.json()).estimate, null);
		const stmts = [];
		for (let i = 0; i < 15; i++) {
			const day = new Date(start + i * 86400000).toISOString().slice(0, 10),
				time = day + 'T12:00:00Z';
			stmts.push(
				s.DB.prepare(
					"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES(?,'HKQuantityTypeIdentifierBodyMass',?,?,?,?, 'kg')",
				).bind('weight-' + i, time, time, day, 80 - 0.04 * i),
			);
			if (i < 14)
				stmts.push(
					s.DB.prepare(
						"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES(?,'HKQuantityTypeIdentifierDietaryEnergyConsumed',?,?,?,?, 'kcal')",
					).bind('calorie-' + i, time, time, day, 2200),
				);
		}
		await s.DB.batch(stmts);
		const r = await (await get()).json();
		assert.ok(Math.abs(r.estimate.tdee - 2508) < 1e-6);
		assert.equal(r.estimate.days, 14);
		assert.equal(r.configured, false);
		const next = { ...r.criteria, energyPerKG: 8000, slope: 'regression' };
		assert.equal((await post({ expectedToken: r.token, criteria: next }, r.clientScope)).status, 200);
		assert.equal((await post({ expectedToken: r.token, criteria: { ...next, energyPerKG: 8100 } }, r.clientScope)).status, 409);
		const updated = await (await get()).json();
		assert.ok(Math.abs(updated.estimate.tdee - 2520) < 1e-6);
		assert.equal(updated.configured, true);
		const forecastResponse = await s.mf.dispatchFetch(base + '/api/v2/health/simulation?day=' + today + '&intake=2520&weeks=8', {
			headers,
		});
		assert.equal(forecastResponse.status, 200);
		const forecast = await forecastResponse.json();
		assert.equal(forecast.baseline, today);
		assert.equal(forecast.points.length, 57);
		assert.ok(forecast.points.every((p) => Math.abs(p.value - updated.estimate.startWeight) < 1e-8));
		await s.DB.prepare("DELETE FROM web_health_samples WHERE uuid IN ('calorie-2','calorie-3')").run();
		assert.equal((await (await get()).json()).estimate, null);
	} finally {
		await s.close();
	}
});
