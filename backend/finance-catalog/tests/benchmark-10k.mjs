import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { startStageWorker } from '../local/stage-worker.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import assert from 'node:assert/strict';
const count = 10000,
	stage = await startStageWorker(),
	today = romeDay(),
	month = today.slice(0, 7);
const base = 'http://localhost';
const auth = {
	authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
	origin: base,
	'content-type': 'application/json',
};
const q = (path, init) => stage.mf.dispatchFetch(base + path, { ...init, headers: { ...auth, ...init?.headers } });
const p95 = (values) => Math.round(values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] * 10) / 10;
async function measure(label, n, action, budget) {
	const timings = [];
	for (let i = 0; i < n; i++) {
		const start = performance.now();
		const r = await action(i);
		assert.equal(r.status, 200, label);
		await r.arrayBuffer();
		timings.push(performance.now() - start);
	}
	const value = p95(timings);
	return { label, samples: n, p95_ms: value, target_ms: budget, pass: value <= budget, min_ms: Math.round(Math.min(...timings) * 10) / 10 };
}
try {
	await stage.DB.batch([
		stage.DB.prepare(
			"WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<=?) INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description,competence_months) SELECT n,CASE n%3 WHEN 0 THEN 'Benzina' WHEN 1 THEN 'Manutenzione' ELSE 'Oggetti' END,-((n%2000)+1)/100.0,date(?,'-'||(n%365)||' days'),CASE n%2 WHEN 0 THEN 'Trade Republic' ELSE 'Revolut' END,'Eseguito','Spesa','Synthetic benchmark expense',1 FROM seq",
		).bind(count, today),
		stage.DB.prepare(
			"INSERT INTO finance_movement_category_v2 SELECT 'synthetic',source_row,CASE source_row%3 WHEN 0 THEN 'fuel' WHEN 1 THEN 'service' ELSE 'objects' END,category,'manual',1 FROM movements WHERE source_row>1",
		),
		stage.DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(?,'Stipendio',1800,?,'Trade Republic','Eseguito','Entrata','Synthetic salary')",
		).bind(count + 2, today),
		stage.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'salary','Stipendio','manual',1)").bind(count + 2),
		stage.DB.prepare("INSERT INTO account_balance_snapshots VALUES(1,'Trade Republic',?,1000000,0),(2,'Revolut',?,100000,0)").bind(
			today,
			today,
		),
	]);
	const cat = await (await q('/api/v2/finance/catalog')).json();
	const paths = [
		['Catalog', '/api/v2/finance/catalog'],
		['Movements first page', '/api/v2/finance/movements?from=' + month + '-01&to=' + today],
		['Category period', '/api/v2/finance/period?last=' + month + '&count=12'],
		['Budget', '/api/v2/finance/budget?month=' + month],
		['Overview', '/api/v2/finance/overview?day=' + today],
	];
	const output = [];
	for (const [label, path] of paths) {
		const warm = await q(path);
		assert.equal(warm.status, 200, path);
		await warm.arrayBuffer();
		output.push(await measure(label, 20, () => q(path), 300));
	}
	output.push(
		await measure(
			'Create expense',
			20,
			() =>
				q('/api/v2/finance/movements/create', {
					method: 'POST',
					headers: { 'x-lifeos-scope': cat.clientScope },
					body: JSON.stringify({
						requestId: randomUUID(),
						expectedRevision: cat.revision,
						type: 'Spesa',
						account: 'Trade Republic',
						name: 'Synthetic write benchmark',
						date: today,
						amountCents: 1234,
						categoryId: 'fuel',
						budgetTreatment: 'ordinary',
					}),
				}),
			750,
		),
	);
	assert.equal((await stage.DB.prepare("SELECT COUNT(*) n FROM movements WHERE description='Synthetic write benchmark'").first()).n, 20);
	assert.equal(
		(
			await stage.DB.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row>?')
				.bind(count + 2)
				.first()
		).n,
		20,
	);
	console.log(
		JSON.stringify(
			{
				fixtureRows: count + 2,
				method: 'warm local Workerd synthetic D1; sequential HTTP dispatch, not production network',
				results: output,
			},
			null,
			2,
		),
	);
} finally {
	await stage.close();
}
