import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocal } from '../local/server.mjs';
import { readRecurringCandidates } from '../../alerts/recurring-candidates.mjs';
import { readPeriodReport } from '../infrastructure/period-report.mjs';
import { changeCatalog } from '../application/mutate.mjs';
import { evaluateSavedDraft } from '../../alerts/custom-evaluate.mjs';
import { readDrafts, writeDrafts } from '../../alerts/custom-drafts.mjs';
import { focusTrends } from '../domain/trends.mjs';

const principal = 'synthetic',
	scope = 'single-principal',
	today = '2026-10-15';
async function fixture(fn) {
	const app = await startLocal();
	try {
		const db = app.DB;
		await db.prepare("INSERT INTO finance_budget_fixed_v2 VALUES('synthetic','fuel',10000)").run();
		await db
			.prepare("INSERT INTO web_settings VALUES('alerts',?,1)")
			.bind(
				JSON.stringify({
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
				}),
			)
			.run();
		const add = async (id, amount, date, category = 'fuel') => {
			await db
				.prepare(
					"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(?,'Benzina',?,?,'Trade Republic','Eseguito','Spesa')",
				)
				.bind(id, amount, date)
				.run();
			if (category)
				await db.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,?,'Benzina','manual',1)").bind(id, category).run();
		};
		await db.prepare("UPDATE movements SET amount=-210,actual_date='2026-08-01' WHERE source_row=1").run();
		await add(2, -225, '2026-09-01');
		await add(3, -220, '2026-10-01');
		const read = async (day = today) => (await readRecurringCandidates(db, principal, scope, day)).candidates;
		const report = async () => readPeriodReport(db, principal, '2026-10', 6, scope);
		await fn({ db, add, read, report });
	} finally {
		await app.close();
	}
}

test('existing synthetic steady fuel, true zero, missing observation, renamed/reassigned/archived identity remain correct', async () =>
	fixture(async ({ db, read, report }) => {
		assert.deepEqual(await read(), []);
		assert.deepEqual(focusTrends((await report()).months, '2026-10', '2026-11').focused, []);
		await db.prepare('UPDATE movements SET amount=-300 WHERE source_row=3').run();
		let candidate = (await read())[0];
		assert.deepEqual(
			[candidate.categoryId, candidate.averageCents, candidate.actualCents, candidate.observations],
			['fuel', 21750, 30000, 2],
		);
		await changeCatalog(db, principal, {
			requestId: 'fuel-rename-audit',
			expectedRevision: 1,
			command: { type: 'rename', id: 'fuel', name: 'Carburante', aliasPreviousName: true },
		});
		candidate = (await read())[0];
		assert.equal(candidate.categoryId, 'fuel');
		assert.equal(candidate.name, 'Carburante');
		await db.prepare('UPDATE movements SET amount=-0.004 WHERE source_row=1').run();
		assert.equal((await read())[0].averageCents, 11250);
		await db.prepare("UPDATE finance_movement_category_v2 SET category_id='objects' WHERE movement_source_row=1").run();
		assert.deepEqual(await read(), []); // moved history is not the same ID; absence not zero
		await db.prepare("UPDATE finance_movement_category_v2 SET category_id='fuel' WHERE movement_source_row=1").run();
		await db.prepare('UPDATE movements SET amount=-210 WHERE source_row=1').run();
		await changeCatalog(db, principal, {
			requestId: 'fuel-archive-audit',
			expectedRevision: 2,
			command: { type: 'archive', id: 'fuel', redirectTo: 'service' },
		});
		assert.equal((await report()).months.at(-1).categories.find((c) => c.id === 'fuel').cents, 30000);
		assert.deepEqual(await read(), []); // historical report remains; no future decision over archived identity
	}));

test('RED: future civil-day expense cannot inflate current month recurring observation', async () =>
	fixture(async ({ db, add, read, report }) => {
		assert.deepEqual(await read(), []);
		await add(4, -80, '2026-10-16T08:30:00+02:00');
		assert.equal((await report()).months.at(-1).categories.find((c) => c.id === 'fuel').cents, 30000); // full-month report deliberately unchanged
		const scoped = await readPeriodReport(db, principal, '2026-10', 6, scope, { asOfDay: today });
		assert.equal(scoped.months.at(-1).categories.find((c) => c.id === 'fuel').cents, 22000);
		assert.equal(scoped.summary.rows.find((c) => c.id === 'fuel').averageCents, 21750);
		assert.equal(scoped.summary.rows.find((c) => c.id === 'fuel').observations, 2);
		await assert.rejects(() => readPeriodReport(db, principal, '2026-10', 6, scope, { asOfDay: '2026-09-30' }), /Invalid period cutoff/);
		const d = await readDrafts(db, principal, scope);
		assert.equal(
			(
				await writeDrafts(db, principal, scope, {
					expectedToken: d.token,
					command: {
						type: 'upsert',
						rule: {
							id: 'fixture-current-month',
							name: 'Fixture',
							operator: 'all',
							conditions: [{ variable: 'expense', period: 'month', category: 'fuel', comparison: 'gt', threshold: '280' }],
						},
					},
				})
			).status,
			'applied',
		);
		const saved = await readDrafts(db, principal, scope);
		const snapshot = async () =>
			(
				await db.batch([
					db.prepare('SELECT * FROM movements ORDER BY source_row'),
					db.prepare('SELECT * FROM finance_movement_category_v2 ORDER BY movement_source_row'),
					db.prepare('SELECT * FROM web_settings ORDER BY key'),
					db.prepare('SELECT * FROM web_alert_log ORDER BY id'),
				])
			).map((r) => r.results);
		const before = await snapshot();
		const actual = await evaluateSavedDraft(db, principal, scope, { id: 'fixture-current-month', day: today, expectedToken: saved.token });
		assert.equal(actual.observations[0].value, 220);
		assert.equal(actual.result, 'no-match');
		assert.deepEqual(await read(), []); // canonical recurring as-of should agree, not claim future €80
		assert.equal((await read('2026-10-16'))[0].actualCents, 30000); // same row becomes eligible next civil day
		assert.deepEqual(await read(), []);
		assert.deepEqual(await snapshot(), before);
	}));

test('RED: future unclassified expense cannot prematurely suppress a genuine current month candidate', async () =>
	fixture(async ({ db, add, read, report }) => {
		await db.prepare('UPDATE movements SET amount=-300 WHERE source_row=3').run();
		assert.equal((await read())[0].actualCents, 30000);
		await add(4, -10, '2026-10-16', null);
		assert.equal((await report()).months.at(-1).complete, false); // full month classification coverage correct
		assert.equal((await read())[0]?.actualCents, 30000); // until tomorrow, known €300 should still be actionable
		assert.deepEqual(await read('2026-10-16'), []);
	}));
