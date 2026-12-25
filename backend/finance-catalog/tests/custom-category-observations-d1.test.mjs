import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocal } from '../local/server.mjs';
import { readPeriodReport } from '../infrastructure/period-report.mjs';
import { isActiveExpenseCategory } from '../domain/catalog.mjs';
import { readDrafts, writeDrafts } from '../../alerts/custom-drafts.mjs';
import { evaluateSavedDraft } from '../../alerts/custom-evaluate.mjs';
const principal = 'synthetic',
	scope = 'single-principal';
const day = '2026-10-15';

async function fixture(fn) {
	const app = await startLocal();
	try {
		const db = app.DB;
		const add = async (id, amount, date, category = 'fuel') => {
			await db
				.prepare(
					"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(?,'Fixture',?,?,'Trade Republic','Eseguito','Spesa')",
				)
				.bind(id, amount, date)
				.run();
			if (category)
				await db.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,?,'Fixture','manual',1)").bind(id, category).run();
		};
		const save = async (id, period, category = 'fuel', comparison = 'gt', threshold = '30') => {
			const prior = await readDrafts(db, principal, scope);
			const rule = { id, name: id, operator: 'all', conditions: [{ variable: 'expense', period, category, comparison, threshold }] };
			return writeDrafts(db, principal, scope, { expectedToken: prior.token, command: { type: 'upsert', rule } });
		};
		const evaluate = async (id, date = day) => {
			const prior = await readDrafts(db, principal, scope);
			return evaluateSavedDraft(db, principal, scope, { id, day: date, expectedToken: prior.token });
		};
		const month = async (m) => (await readPeriodReport(db, principal, m, 3, scope)).months.at(-1);
		const snapshot = async () => {
			const statements = [
				'SELECT * FROM movements ORDER BY source_row',
				'SELECT * FROM finance_movement_category_v2 ORDER BY movement_source_row',
				'SELECT * FROM finance_catalog_revision ORDER BY account_id',
				'SELECT * FROM finance_category_groups_v2 ORDER BY account_id,id',
				'SELECT * FROM finance_categories_v2 ORDER BY account_id,id',
				'SELECT * FROM web_settings ORDER BY key',
				'SELECT * FROM web_alert_log ORDER BY id',
			];
			return (await db.batch(statements.map((s) => db.prepare(s)))).map((r) => r.results);
		};
		await fn({ db, add, save, evaluate, month, snapshot });
	} finally {
		await app.close();
	}
}

test('mislinked income category on an executed expense invalidates entire same-period observation, like canonical report', async () =>
	fixture(async ({ db, add, save, evaluate, month, snapshot }) => {
		assert.equal((await save('monthly', 'month')).status, 'applied');
		assert.equal((await evaluate('monthly')).observations[0].value, 35);
		await add(2, -12, day, 'salary');
		const report = await month('2026-10');
		assert.equal(report.complete, false);
		assert.equal(report.unresolvedCents, 1200);
		assert.equal(report.categories.find((c) => c.id === 'fuel').cents, 3500);
		const before = await snapshot();
		const result = await evaluate('monthly');
		assert.equal(result.result, 'unknown');
		assert.deepEqual(result.observations, [{ value: null, label: 'Benzina', reason: 'Movimenti non riconciliati' }]);
		assert.deepEqual(await evaluate('monthly'), result);
		assert.equal(result.notificationWrites, false);
		assert.deepEqual(await snapshot(), before);
		// Missing classification is incomplete too, not silently zero.
		await db.prepare('DELETE FROM finance_movement_category_v2 WHERE movement_source_row=2').run();
		assert.equal((await month('2026-10')).unresolvedCents, 1200);
		assert.equal((await evaluate('monthly')).result, 'unknown');
	}));

test('matching civil-day bounds include legacy ISO time and last day of closed month, exclude next day', async () =>
	fixture(async ({ add, save, evaluate, month, snapshot }) => {
		await add(2, -12.34, day + 'T23:59:59Z');
		await add(3, -99, '2026-10-16');
		await add(4, -17.89, '2026-09-30T23:59:59+02:00');
		await add(5, -0.004, '2026-11-01', 'objects');
		await add(6, -8.25, '2026-03-29T23:59:59+02:00');
		await add(7, -99, '2026-03-30T00:00:00+02:00');
		assert.equal((await save('daily', 'day')).status, 'applied');
		assert.equal((await save('closed', 'closed-month')).status, 'applied');
		assert.equal((await save('monthly', 'month')).status, 'applied');
		assert.equal((await save('zero', 'day', 'objects', 'lte', '0')).status, 'applied');
		const before = await snapshot();
		assert.equal((await month('2026-10')).categories.find((c) => c.id === 'fuel').cents, 14634);
		assert.equal((await evaluate('daily')).observations[0].value, 47.34);
		assert.equal((await evaluate('monthly')).observations[0].value, 47.34);
		assert.equal((await evaluate('daily', '2026-03-29')).observations[0].value, 8.25);
		assert.equal((await evaluate('closed')).observations[0].value, 17.89);
		assert.equal((await month('2026-09')).categories.find((c) => c.id === 'fuel').cents, 1789);
		assert.equal((await evaluate('zero', '2026-11-01')).observations[0].value, 0);
		assert.equal((await evaluate('zero', '2026-11-01')).result, 'match');
		assert.equal((await evaluate('zero', day)).result, 'unknown');
		assert.equal((await evaluate('zero', day)).observations[0].value, null);
		assert.deepEqual(await snapshot(), before);
	}));

test('archived group and target suspend rule observation but preserve historical report totals', async () =>
	fixture(async ({ db, save, evaluate, month, snapshot }) => {
		assert.equal((await save('rule', 'month')).status, 'applied');
		assert.equal((await evaluate('rule')).result, 'match');
		// Deliberate inconsistent legacy fixture; public archive_group rejects active children.
		await db.prepare("UPDATE finance_category_groups_v2 SET archived=1 WHERE id='transport'").run();
		const before = await snapshot();
		assert.equal((await month('2026-10')).complete, true);
		assert.equal((await month('2026-10')).categories.find((c) => c.id === 'fuel').cents, 3500);
		const suspended = await evaluate('rule');
		assert.equal(suspended.result, 'unknown');
		assert.equal(suspended.observations[0].value, null);
		assert.deepEqual(await snapshot(), before);
		await assert.rejects(() => save('new', 'day'), /Invalid custom rule/);
		await db.prepare("UPDATE finance_category_groups_v2 SET archived=0 WHERE id='transport'").run();
		await db.prepare("UPDATE finance_categories_v2 SET archived=1 WHERE id='fuel'").run();
		assert.equal((await evaluate('rule')).result, 'unknown');
		assert.equal((await month('2026-10')).categories.find((c) => c.id === 'fuel').cents, 3500);
		await assert.rejects(() => save('new', 'day'), /Invalid custom rule/);
	}));

test('active eligibility rejects missing group, non-expense target and missing saved category without reclassifying history', async () => {
	const category = { id: 'temporary', kind: 'expense', archived: false, groupId: 'home' };
	assert.equal(isActiveExpenseCategory(category, []), false);
	assert.equal(isActiveExpenseCategory(category, [{ id: 'home', archived: false }]), true);
	assert.equal(isActiveExpenseCategory({ ...category, kind: 'income' }, [{ id: 'home', archived: false }]), false);
	await fixture(async ({ db, save, evaluate, month, snapshot }) => {
		await assert.rejects(() => save('invalid', 'day', 'salary'), /Invalid custom rule/);
		await db
			.prepare(
				"INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind) VALUES('synthetic','temporary','home','Temporary','temporary','expense')",
			)
			.run();
		assert.equal((await save('missing', 'day', 'temporary')).status, 'applied');
		await db.prepare("DELETE FROM finance_categories_v2 WHERE id='temporary'").run();
		const before = await snapshot();
		assert.equal((await evaluate('missing')).result, 'unknown');
		assert.equal((await month('2026-10')).categories.find((c) => c.id === 'fuel').cents, 3500);
		assert.deepEqual(await snapshot(), before);
	});
});
