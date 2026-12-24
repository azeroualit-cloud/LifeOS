import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { planLegacyCatalog } from '../application/legacy-plan.mjs';
function fixture() {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec(`
 CREATE TABLE web_settings(key TEXT PRIMARY KEY,doc TEXT,modified INTEGER);
 INSERT INTO web_settings VALUES('finance-categories','{"groups":[{"name":"Auto","items":["Benzina","Manutenzione"]},{"name":"Casa","items":["Utenze"]}],"income":["Stipendio"]}',4);
 CREATE TABLE financial_categories(id INTEGER PRIMARY KEY,name TEXT,sort_order INTEGER);
 INSERT INTO financial_categories VALUES(1,'Auto',1),(2,'Casa',2);
 CREATE TABLE financial_category_mappings(detail_category TEXT PRIMARY KEY,category_id INTEGER);
 INSERT INTO financial_category_mappings VALUES('Benzina',1),('Manutenzione',1),('Utenze',2),('Oggetti',2);
 CREATE TABLE financial_category_rules(id INTEGER PRIMARY KEY,pattern TEXT,detail_category TEXT,priority INTEGER);
 INSERT INTO financial_category_rules VALUES(1,'fuel','Benzina',1),(2,'old','Oggetti',2);
 CREATE TABLE movements(source_row INTEGER PRIMARY KEY,category TEXT,amount REAL,description TEXT,merchant TEXT,notes TEXT,movement_type TEXT);
 INSERT INTO movements VALUES(1,'Benzina',-35,'B','M','[Categoria manuale]','Spesa'),(2,'Oggetti',-8,'O','','','Spesa'),(3,'Stipendio',1500,'P','','','Entrata');
 CREATE TABLE movement_financial_categories(movement_source_row INTEGER PRIMARY KEY,category_id INTEGER,detail_category TEXT,source_category TEXT,source_fingerprint TEXT);
 INSERT INTO movement_financial_categories SELECT source_row,CASE source_row WHEN 1 THEN 1 ELSE 2 END,category,category,COALESCE(category,'')||char(31)||COALESCE(description,'')||char(31)||COALESCE(merchant,'')||char(31)||COALESCE(notes,'') FROM movements WHERE source_row<3;
 `);
	const DB = {
		prepare(sql) {
			return {
				bind(...args) {
					return {
						execute() {
							return { results: sqlite.prepare(sql).all(...args) };
						},
					};
				},
				execute() {
					return { results: sqlite.prepare(sql).all() };
				},
			};
		},
		async batch(stmts) {
			sqlite.exec('BEGIN');
			try {
				const results = stmts.map((s) => s.execute());
				sqlite.exec('COMMIT');
				return results;
			} catch (e) {
				sqlite.exec('ROLLBACK');
				throw e;
			}
		},
	};
	return { DB, sqlite };
}
test('legacy source reader sees both catalogs and exact historical classification; no names or ledger rows rewritten', async () => {
	const { DB, sqlite } = fixture();
	const source = await readLegacyMigrationSource(DB);
	assert.equal(source.pickerRevision, 4);
	assert.deepEqual(
		source.mappings.map((m) => [m.key, m.group]),
		[
			['Benzina', 'Auto'],
			['Manutenzione', 'Auto'],
			['Oggetti', 'Casa'],
			['Utenze', 'Casa'],
		],
	);
	assert.deepEqual(
		source.rows.map((r) => [r.sourceRow, r.rawKey, r.detailKey, r.manual, r.projectionCurrent, r.cents]),
		[
			[1, 'Benzina', 'Benzina', true, true, -3500],
			[2, 'Oggetti', 'Oggetti', false, true, -800],
			[3, 'Stipendio', null, false, false, 150000],
		],
	);
	assert.equal(sqlite.prepare('SELECT count(*) n FROM movements').get().n, 3);
	sqlite.close();
});
test('deterministic plan preserves selectable and archived history, flags retired rule, requires explicit choice', async () => {
	const { DB, sqlite } = fixture();
	const source = await readLegacyMigrationSource(DB);
	const a = await planLegacyCatalog(source);
	const b = await planLegacyCatalog(source);
	assert.deepEqual(a, b);
	assert.equal(a.ready, false);
	assert.deepEqual(
		a.issues.map((i) => i.type),
		['inactive_rule_target'],
	);
	assert.deepEqual(
		a.catalog.categories.filter((c) => c.archived).map((c) => c.name),
		['Oggetti'],
	);
	assert.equal(a.reconciliation.coverage.complete, true);
	const fixed = await planLegacyCatalog(source, { disableRules: ['2'] });
	assert.equal(fixed.ready, true);
	assert.equal(fixed.rules.length, 2);
	assert.equal(fixed.rules.find((r) => r.id === '2').enabled, false);
	assert.equal(fixed.reconciliation.coverage.totalCents, 145700);
	const income = fixed.catalog.categories.find((c) => c.name === 'Stipendio');
	assert.equal(income.kind, 'income');
	assert.equal(fixed.reconciliation.resolved.find((r) => r.sourceRow === 3).categoryId, income.id);
	sqlite.close();
});
test('different groups and unknown historical key block import; no normalize-match across different labels', async () => {
	const { DB, sqlite } = fixture();
	sqlite.exec(
		"UPDATE financial_category_mappings SET category_id=2 WHERE detail_category='Benzina';INSERT INTO movements VALUES(4,' benzina ',-5,'','','','Spesa');",
	);
	const source = await readLegacyMigrationSource(DB);
	const p = await planLegacyCatalog(source, { disableRules: ['2'] });
	assert.equal(p.ready, false);
	assert.deepEqual(p.issues.map((x) => x.type).sort(), ['group_conflict', 'unknown_history']);
	assert.equal(p.reconciliation.coverage.unresolvedCount, 1);
	const resolved = await planLegacyCatalog(source, { groupByKey: { Benzina: 'Auto' }, disableRules: ['2'] });
	assert.deepEqual(
		resolved.issues.map((x) => x.type),
		['unknown_history'],
	);
	assert.equal(resolved.ready, false);
	sqlite.close();
});
import { legacyPicker } from '../application/legacy-picker.mjs';
test('explicit historical-only key creates archived identity and cannot enter active picker or rewrite amount', async () => {
	const { DB, sqlite } = fixture();
	sqlite.exec("INSERT INTO movements VALUES(4,'Persone',-10,'','','','Spesa')");
	const source = await readLegacyMigrationSource(DB);
	const open = await planLegacyCatalog(source, { disableRules: ['2'] });
	assert.equal(open.ready, false);
	const resolved = await planLegacyCatalog(source, {
		disableRules: ['2'],
		historicalKeys: [{ key: 'Persone', group: 'Storico non categorizzato', kind: 'expense' }],
	});
	assert.equal(resolved.ready, true);
	const category = resolved.catalog.categories.find((x) => x.name === 'Persone');
	assert.ok(category.archived);
	assert.equal(
		legacyPicker(resolved.catalog)
			.groups.flatMap((x) => x.items)
			.includes('Persone'),
		false,
	);
	const row = resolved.reconciliation.resolved.find((x) => x.sourceRow === 4);
	assert.deepEqual({ label: row.labelAtWrite, cents: row.cents, id: row.categoryId }, { label: 'Persone', cents: -1000, id: category.id });
	assert.equal(sqlite.prepare('SELECT category FROM movements WHERE source_row=4').get().category, 'Persone');
	await assert.rejects(
		planLegacyCatalog(source, {
			disableRules: ['2'],
			historicalKeys: [{ key: 'Inventata', group: 'Storico non categorizzato', kind: 'expense' }],
		}),
		/historical/i,
	);
	sqlite.close();
});
test('plan-only legacy category gets an explicit archived identity and is not invented from unrelated text', async () => {
	const { DB, sqlite } = fixture();
	sqlite.exec('CREATE TABLE finance_plans_v2_state(id INTEGER PRIMARY KEY,revision INTEGER,document TEXT);');
	const document = JSON.stringify({
		version: 1,
		plans: { p: { category: 'Straordinarie', kind: 'goal' } },
		payments: {},
		expenseRoutingCommands: {},
	});
	sqlite.prepare('INSERT INTO finance_plans_v2_state VALUES(1,9,?)').run(document);
	const source = await readLegacyMigrationSource(DB);
	assert.deepEqual(source.planKeys, ['Straordinarie']);
	const p = await planLegacyCatalog(source, {
		disableRules: ['2'],
		historicalKeys: [{ key: 'Straordinarie', group: 'Storico non categorizzato', kind: 'expense' }],
	});
	assert.equal(p.ready, true);
	assert.ok(p.catalog.categories.find((c) => c.name === 'Straordinarie').archived);
	assert.equal(
		legacyPicker(p.catalog)
			.groups.flatMap((x) => x.items)
			.includes('Straordinarie'),
		false,
	);
	sqlite.close();
});
test('historical classifications are reconciled by movement type, not a shared expense label', async () => {
	const { DB, sqlite } = fixture();
	try {
		const source = await readLegacyMigrationSource(DB);
		source.rows.push(
			{
				sourceRow: 4,
				rawKey: 'Benzina',
				detailKey: 'Benzina',
				manual: false,
				projectionCurrent: true,
				cents: -10000,
				type: 'Trasferimento',
			},
			{ sourceRow: 5, rawKey: 'Benzina', detailKey: 'Benzina', manual: false, projectionCurrent: true, cents: 10000, type: 'Investimento' },
			{ sourceRow: 6, rawKey: 'Benzina', detailKey: 'Benzina', manual: false, projectionCurrent: true, cents: 10000, type: 'Entrata' },
		);
		for (const row of source.rows.slice(0, 3)) row.type = row.cents < 0 ? 'Spesa' : 'Entrata';
		const base = { disableRules: ['2'] };
		const blocked = await planLegacyCatalog(source, base);
		assert.equal(blocked.ready, false);
		assert.equal(blocked.reconciliation.coverage.unresolvedCount, 3);
		const structuralByType = {
			Trasferimento: { name: 'Trasferimento', group: 'Trasferimenti', kind: 'transfer' },
			Investimento: { name: 'Investimenti', group: 'Investimenti', kind: 'other' },
			Entrata: { name: 'Altre entrate', group: 'Entrate', kind: 'income' },
		};
		const plan = await planLegacyCatalog(source, { ...base, structuralByType });
		assert.equal(plan.ready, true);
		for (const [row, kind] of [
			[4, 'transfer'],
			[5, 'other'],
			[6, 'income'],
		]) {
			const link = plan.reconciliation.resolved.find((r) => r.sourceRow === row);
			const category = plan.catalog.categories.find((c) => c.id === link.categoryId);
			assert.equal(category.kind, kind);
			assert.equal(link.labelAtWrite, 'Benzina');
		}
		assert.equal(plan.catalog.categories.find((c) => c.kind === 'transfer').archived, false);
	} finally {
		sqlite.close();
	}
});
