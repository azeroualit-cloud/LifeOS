import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('forecast and planning settings preserve legacy storage and reject stale edits', async () => {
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
		await stage.DB.prepare('CREATE TABLE IF NOT EXISTS os_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)').run();
		const forecast = { saving: 300, horizon: 12, b13: true, b14: false, a13: null, a14: 500, from: '2026-01', future: 'keep' };
		await stage.DB.prepare("INSERT INTO os_meta VALUES('web_forecast_settings_v1',?)").bind(JSON.stringify(forecast)).run();
		for (const [sheet, row, values] of [
			['Budget', 13, ['preserve', ...Array(13).fill(''), 10000]],
			['Budget', 14, ['keep row', ...Array(13).fill(''), 300]],
			['LifeOS Settings', 1, [5000, 'other preference']],
		]) {
			await stage.DB.prepare('INSERT INTO source_rows VALUES(?,?,?)').bind(sheet, row, JSON.stringify(values)).run();
		}
		const fpath = '/api/v2/finance/forecast-settings',
			fresponse = await get(fpath);
		assert.equal(fresponse.status, 200);
		const f = await fresponse.json();
		assert.equal(f.settings.saving, 300);
		assert.equal(f.settings.from, '2026-01');
		const next = { ...forecast, horizon: 24, saving: 400 };
		assert.equal((await post(fpath, { expectedToken: f.token, settings: next }, f.clientScope)).status, 200);
		assert.equal((await post(fpath, { expectedToken: f.token, settings: next }, f.clientScope)).status, 200);
		assert.equal((await post(fpath, { expectedToken: f.token, settings: { ...next, saving: 500 } }, f.clientScope)).status, 409);
		const legacy = await (await post('/api/getForecastSettings', [])).json();
		assert.equal(legacy.saving, 400);
		assert.equal(legacy.horizon, 24);
		assert.equal((await post('/api/saveForecastSettings', [forecast])).status, 409);
		assert.equal(
			JSON.parse((await stage.DB.prepare("SELECT value FROM os_meta WHERE key='web_forecast_settings_v1'").first()).value).future,
			'keep',
		);
		const ppath = '/api/v2/finance/planning-settings',
			presponse = await get(ppath);
		assert.equal(presponse.status, 200);
		const p = await presponse.json();
		assert.equal(p.projectionCents, null);
		assert.equal(p.balanceCents, null);
		assert.equal(p.goalCents, 1000000);
		assert.equal(p.monthlySavingCents, 30000);
		assert.equal(p.savingsTargetCents, 500000);
		const change = { expectedToken: p.token, goalCents: 1200000, monthlySavingCents: 45000, savingsTargetCents: 700000 };
		assert.equal((await post(ppath, change, p.clientScope)).status, 200);
		assert.equal((await post(ppath, change, p.clientScope)).status, 200);
		assert.equal((await post(ppath, { ...change, monthlySavingCents: 55000 }, p.clientScope)).status, 409);
		const goal = JSON.parse(
			(await stage.DB.prepare("SELECT values_json FROM source_rows WHERE sheet='Budget' AND row_number=13").first()).values_json,
		);
		assert.equal(goal[0], 'preserve');
		assert.equal(goal[14], 12000);
		const target = JSON.parse(
			(await stage.DB.prepare("SELECT values_json FROM source_rows WHERE sheet='LifeOS Settings' AND row_number=1").first()).values_json,
		);
		assert.deepEqual(target, [7000, 'other preference']);
		assert.equal((await post('/api/savePlanningSettings', [10000, 300, 5000])).status, 409);
		await stage.DB.prepare(
			"INSERT INTO account_balance_snapshots(id,account,as_of_day,amount_cents,event_watermark) VALUES(1,'Trade Republic','2026-10-01',123456,0)",
		).run();
		const planned = await (await get(ppath)).json();
		assert.equal(planned.balanceCents, 123456);
		assert.equal(planned.projectionCents, 123456 + 45000 * planned.monthsRemaining);
		const fresh = await (await get(fpath)).json();
		assert.equal(
			(await post(fpath, { expectedToken: fresh.token, settings: { ...fresh.settings, saving: true } }, fresh.clientScope)).status,
			400,
		);
	} finally {
		await stage.close();
	}
});
