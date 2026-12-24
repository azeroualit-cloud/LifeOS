import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCategoryPeriod } from '../../finance-catalog/domain/period-summary.mjs';
const month = (month, rows, complete = true, observed = true) => ({
	month,
	complete,
	observed,
	categories: rows.map(([id, cents]) => ({ id, name: id === 'fuel' ? 'Carburante' : id, cents })),
});
test('closed observed averages are keyed by identity; missing or partial observations do not fabricate zero', () => {
	const report = [
		month('2026-07', [
			['fuel', 21000],
			['savings', 10000],
		]),
		month('2026-08', [['other', 2000]]),
		month('2026-09', [['fuel', 99900]], false),
		month('2026-10', [['fuel', 22500]]),
		month('2026-11', [], true, false),
		month('2026-12', [['fuel', 99900]]),
	];
	const result = summarizeCategoryPeriod(report, new Set(['savings']), '2026-12');
	assert.equal(result.observedMonths, 3);
	assert.equal(result.requestedMonths, 6);
	assert.deepEqual(
		result.rows.find((c) => c.id === 'fuel'),
		{ id: 'fuel', name: 'Carburante', totalCents: 43500, averageCents: 21750, observations: 2, normal: true },
	);
	assert.equal(result.normal.averageCents, 15167);
	assert.equal(result.normal.totalCents, 45500);
	assert.equal(
		result.normal.top.some((c) => c.id === 'savings'),
		false,
	);
});

test('native v2 period and web return identical closed-month averages by category identity', async () => {
	const { startStageWorker } = await import('../local/stage-worker.mjs');
	const s = await startStageWorker();
	try {
		const base = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + s.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const native = await s.mf.dispatchFetch(base + '/api/getFinanceCategoryPeriod', {
			method: 'POST',
			headers,
			body: JSON.stringify(['2026-10', 3, 2]),
		});
		assert.equal(native.status, 200);
		const n = await native.json(),
			w = await (await s.mf.dispatchFetch(base + '/api/v2/finance/period?last=2026-10&count=3', { headers })).json();
		assert.deepEqual(n.summary, w.summary);
		assert.equal(n.revision, w.revision);
		const v1 = await (
			await s.mf.dispatchFetch(base + '/api/getFinanceCategoryPeriod', { method: 'POST', headers, body: JSON.stringify(['2026-10', 3]) })
		).json();
		assert.equal(v1.version, 1);
		assert.equal(v1.summary, undefined);
	} finally {
		await s.close();
	}
});
