import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import { mutatePlan } from '../../finance-plans/application/service.mjs';
test('forecast API uses persisted settings, actual account balance and plan due once', async () => {
	const stage = await startStageWorker();
	try {
		const today = romeDay(),
			m = today.slice(0, 7),
			[y, n] = m.split('-').map(Number),
			next = new Date(Date.UTC(y, n, 1)).toISOString().slice(0, 7);
		const headers = { authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64') };
		const get = () => stage.mf.dispatchFetch('http://localhost/api/v2/finance/forecast', { headers });
		await stage.DB.prepare("INSERT INTO os_meta VALUES('web_forecast_settings_v1',?)")
			.bind(JSON.stringify({ saving: 200, horizon: 6, b13: false, b14: false, a13: null, a14: null, from: null }))
			.run();
		const no = await get();
		assert.equal(no.status, 200);
		assert.equal((await no.json()).status, 'unavailable');
		await stage.DB.prepare("INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic',?,100000,0)").bind(today).run();
		const plan = await mutatePlan(
			stage.DB,
			'synthetic',
			{
				requestId: 'forecast-goal-001',
				expectedRevision: 0,
				catalogRevision: 1,
				command: {
					type: 'create',
					kind: 'goal',
					categoryId: 'service',
					name: 'Future cost',
					amountCents: 15000,
					startMonth: m,
					endMonth: next,
				},
			},
			'single-principal',
			today,
		);
		assert.equal(plan.status, 'applied');
		const response = await get();
		assert.equal(response.status, 200);
		const result = await response.json();
		assert.equal(result.status, 'available');
		assert.equal(result.startingCents, 100000);
		assert.deepEqual(result.points[0], { month: next, balanceCents: 105000, savingCents: 20000, bonusCents: 0, paymentCents: 15000 });
		assert.equal(result.points.length, 6);
		assert.equal(result.points[1].balanceCents, 125000);
	} finally {
		await stage.close();
	}
});
