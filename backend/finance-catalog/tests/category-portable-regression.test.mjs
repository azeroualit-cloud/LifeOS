import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

const expected = {
	current: 'Carburante',
	id: 'fuel',
	historical: 'Benzina',
	expenseCents: 3500,
	rawAmount: -35,
};
function verifyCategory(actual) {
	assert.deepEqual(actual, expected);
}

test('authenticated canonical rename keeps stable category ID and current labels across web and native report, while raw label and cents stay unchanged', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'https://localhost';
		const authorization = 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64');
		const headers = { authorization, origin: base, 'content-type': 'application/json' };
		const get = async (path) => {
			const r = await stage.mf.dispatchFetch(base + path, { headers: { authorization } });
			assert.equal(r.status, 200, path);
			return { data: await r.json(), scope: r.headers.get('x-lifeos-verified-scope') };
		};
		const rpc = async (method, ...args) => {
			const r = await stage.mf.dispatchFetch(base + '/api/' + method, { method: 'POST', headers, body: JSON.stringify(args) });
			assert.equal(r.status, 200, method);
			return r.json();
		};
		const path = '/api/v2/finance/catalog';
		const first = await get(path);
		const scope = first.data.clientScope;
		assert.equal(first.scope, scope);
		assert.equal(first.data.categories.find((c) => c.id === 'fuel').name, 'Benzina');
		const before = await stage.DB.prepare(
			'SELECT m.category,m.amount,l.category_id,l.label_at_write FROM movements m JOIN finance_movement_category_v2 l ON l.movement_source_row=m.source_row WHERE m.source_row=1',
		).first();
		assert.deepEqual(before, { category: 'Benzina', amount: -35, category_id: 'fuel', label_at_write: 'Benzina' });
		const request = {
			requestId: 'portable-category-rename',
			expectedRevision: first.data.revision,
			command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
		};
		const reply = await stage.mf.dispatchFetch(base + path, {
			method: 'POST',
			headers: { ...headers, 'x-lifeos-scope': scope },
			body: JSON.stringify(request),
		});
		assert.equal(reply.status, 200);
		assert.equal((await reply.json()).status, 'applied');
		const after = await get(path);
		assert.equal(after.scope, scope);
		assert.equal(after.data.categories.find((c) => c.id === 'fuel').name, 'Carburante');
		const picker = await rpc('getSettings', 'finance-categories');
		assert.equal(picker.doc.groups.flatMap((g) => g.items).includes('Carburante'), true);
		assert.equal(picker.doc.groups.flatMap((g) => g.items).includes('Benzina'), false);
		const legacy = await rpc('getFinanceCategoryPeriod', '2026-10', 3);
		assert.deepEqual(legacy.months[2].categories, [{ name: 'Carburante', amount: 35 }]);
		const nativeV2 = await rpc('getFinanceCategoryPeriod', '2026-10', 3, 2);
		assert.deepEqual(
			nativeV2.months[2].categories.map((c) => ({ id: c.id, name: c.name, cents: c.cents })),
			[{ id: 'fuel', name: 'Carburante', cents: 3500 }],
		);
		const report = await get('/api/v2/finance/period?last=2026-10&count=3');
		assert.equal(report.scope, scope);
		const category = report.data.months[2].categories[0];
		const movements = await get('/api/v2/finance/movements?from=2026-10-01&to=2026-10-31&limit=50');
		const row = movements.data.rows.find((r) => r.row === 1);
		assert.equal(row.categoryId, 'fuel');
		assert.equal(row.categoryName, 'Carburante');
		assert.equal(row.historicalCategory, 'Benzina');
		assert.equal(row.amountCents, -3500);
		const raw = await stage.DB.prepare(
			'SELECT m.category,m.amount,l.category_id,l.label_at_write FROM movements m JOIN finance_movement_category_v2 l ON l.movement_source_row=m.source_row WHERE m.source_row=1',
		).first();
		assert.deepEqual(raw, before);
		verifyCategory({
			current: category.name,
			id: category.id,
			historical: raw.category,
			expenseCents: category.cents,
			rawAmount: raw.amount,
		});
	} finally {
		await stage.close();
	}
});
test('stable-category oracle independently refuses the historical stale analytics label and wrong cent or identity outputs', () => {
	verifyCategory({ ...expected });
	for (const wrong of [
		{ current: 'Benzina' },
		{ id: 'different' },
		{ historical: 'Carburante' },
		{ expenseCents: 3501 },
		{ rawAmount: -34.99 },
	])
		assert.throws(() => verifyCategory({ ...expected, ...wrong }), { name: 'AssertionError' });
});
