import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('native recurring alert adapts to two closed observed months, uses stable identity and refuses missing observations', async () => {
	const s = await startStageWorker();
	try {
		const origin = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin,
				'content-type': 'application/json',
			};
		const post = (path, input) => s.mf.dispatchFetch(origin + path, { method: 'POST', headers, body: JSON.stringify(input) });
		await s.DB.prepare('INSERT INTO finance_budget_fixed_v2 VALUES(?,?,?)').bind('synthetic', 'fuel', 10000).run();
		const settings = {
			version: 2,
			rules: [
				{
					id: 'recurring-fixture',
					type: 'recurringOver',
					name: 'Spesa ricorrente',
					enabled: true,
					params: { percent: 25, euro: 15, frequency: 1 },
					delivery: 'sound',
				},
			],
		};
		await s.DB.prepare("INSERT INTO web_settings(key,doc,modified) VALUES('alerts',?,1)").bind(JSON.stringify(settings)).run();
		const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit' }).format(new Date());
		const previous = (d) => {
			const [y, m] = month.split('-').map(Number);
			return new Date(Date.UTC(y, m - 1 - d, 1)).toISOString().slice(0, 7);
		};
		await s.DB.prepare('UPDATE movements SET amount=-210,actual_date=? WHERE source_row=1')
			.bind(previous(2) + '-01')
			.run();
		for (const [row, m, amount] of [
			[2, previous(1), -225],
			[3, month, -220],
		]) {
			await s.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(?,'Benzina',?,?,'Trade Republic','Eseguito','Spesa')",
			)
				.bind(row, amount, m + '-01')
				.run();
			await s.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'fuel','Benzina','manual',1)").bind(row).run();
		}
		let r = await post('/api/getFinanceAlertCandidates', []);
		assert.equal(r.status, 200);
		assert.deepEqual((await r.json()).candidates, []);
		await s.DB.prepare('UPDATE movements SET amount=-300 WHERE source_row=3').run();
		r = await post('/api/getFinanceAlertCandidates', []);
		assert.equal(r.status, 200);
		let out = await r.json();
		assert.equal(out.candidates.length, 1);
		assert.equal(out.candidates[0].categoryId, 'fuel');
		assert.equal(out.candidates[0].averageCents, 21750);
		assert.equal(out.candidates[0].actualCents, 30000);
		const web = await s.mf.dispatchFetch(origin + '/api/v2/alerts?month=' + month, { headers });
		assert.equal(web.status, 200);
		assert.deepEqual((await web.json()).recurring, out);
		assert.equal((await s.DB.prepare('SELECT count(*) n FROM web_alert_log').first()).n, 0);
		await s.DB.prepare('DELETE FROM movements WHERE source_row=2').run();
		r = await post('/api/getFinanceAlertCandidates', []);
		assert.deepEqual((await r.json()).candidates, []);
	} finally {
		await s.close();
	}
});
