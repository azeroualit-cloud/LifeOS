import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../application/import-legacy.mjs';
import { readCatalog, readCategoryTotals } from '../infrastructure/read.mjs';
import { legacyPicker } from '../application/legacy-picker.mjs';
const setup = `CREATE TABLE web_settings(key TEXT PRIMARY KEY,doc TEXT,modified INTEGER);
 INSERT INTO web_settings VALUES('finance-categories','{"groups":[{"name":"Auto","items":["Benzina"]}],"income":["Stipendio"]}',4);
 CREATE TABLE financial_categories(id INTEGER PRIMARY KEY,name TEXT,sort_order INTEGER);
 INSERT INTO financial_categories VALUES(1,'Auto',1),(2,'Casa',2);
 CREATE TABLE financial_category_mappings(detail_category TEXT PRIMARY KEY,category_id INTEGER);
 INSERT INTO financial_category_mappings VALUES('Benzina',1),('Oggetti',2);
 CREATE TABLE financial_category_rules(id INTEGER PRIMARY KEY,pattern TEXT,detail_category TEXT,priority INTEGER);
 INSERT INTO financial_category_rules VALUES(1,'fuel','Benzina',1),(2,'old','Oggetti',2);
 CREATE TABLE movements(source_row INTEGER PRIMARY KEY,category TEXT,amount REAL,description TEXT,merchant TEXT,notes TEXT,actual_date TEXT,account TEXT,status TEXT,movement_type TEXT);
 INSERT INTO movements VALUES(1,'Benzina',-35,'B','M','[Categoria manuale]','2026-10-15','Trade Republic','Eseguito','Spesa'),(2,'Oggetti',-8,'O','','','2026-10-16','Revolut','Eseguito','Spesa'),(3,'Stipendio',1500,'P','','','2026-10-17','Revolut','Eseguito','Entrata');
 CREATE TABLE movement_financial_categories(movement_source_row INTEGER PRIMARY KEY,category_id INTEGER,detail_category TEXT,source_category TEXT,source_fingerprint TEXT);
 INSERT INTO movement_financial_categories SELECT source_row,CASE source_row WHEN 1 THEN 1 ELSE 2 END,category,category,COALESCE(category,'')||char(31)||COALESCE(description,'')||char(31)||COALESCE(merchant,'')||char(31)||COALESCE(notes,'') FROM movements WHERE source_row<3;`;
async function fixture() {
	const mf = new Miniflare(
		convertV4MiniflareOptions({
			modules: true,
			script: 'export default { fetch(){return new Response("synthetic import")}}',
			compatibilityDate: '2026-12-01',
			d1Databases: { DB: 'migration' },
			d1Persist: false,
		}),
	);
	const db = await mf.getD1Database('DB');
	const schemas = ['001-catalog.sql', '002-import-receipt.sql'].map((f) =>
		readFileSync(new URL('../infrastructure/' + f, import.meta.url), 'utf8').replace(/^\s*--.*$/gm, ''),
	);
	await db.batch(
		[setup, ...schemas]
			.join('\n')
			.split(';')
			.map((s) => s.trim())
			.filter(Boolean)
			.map((s) => db.prepare(s)),
	);
	return { db, mf };
}
const choices = { disableRules: ['2'] };
test('real D1 migration blocks ambiguous rules; approved import is atomic and idempotent, ledger and legacy unchanged', async () => {
	const { db, mf } = await fixture();
	try {
		const source = await readLegacyMigrationSource(db);
		const blocked = await applyLegacyImport(db, 'u', source);
		assert.equal(blocked.status, 'blocked');
		assert.equal(await readCatalog(db, 'u'), null);
		const ledger = (await db.prepare('SELECT * FROM movements ORDER BY source_row').all()).results;
		const settings = (await db.prepare('SELECT * FROM web_settings').all()).results;
		const result = await applyLegacyImport(db, 'u', source, choices);
		assert.equal(result.status, 'applied');
		assert.equal(result.revision, 1);
		assert.deepEqual(await applyLegacyImport(db, 'u', source, choices), result);
		assert.equal((await db.prepare('SELECT count(*) n FROM finance_movement_category_v2').first()).n, 3);
		const cat = await readCatalog(db, 'u');
		assert.deepEqual(legacyPicker(cat), { groups: [{ name: 'Auto', items: ['Benzina'] }], income: ['Stipendio'] });
		const totals = await readCategoryTotals(db, 'u', '2026-10-01', '2026-11-01');
		assert.deepEqual(
			totals.map(({ name, cents, archived }) => ({ name, cents, archived })),
			[
				{ name: 'Benzina', cents: 3500, archived: false },
				{ name: 'Oggetti', cents: 800, archived: true },
			],
		);
		assert.deepEqual((await db.prepare('SELECT * FROM movements ORDER BY source_row').all()).results, ledger);
		assert.deepEqual((await db.prepare('SELECT * FROM web_settings').all()).results, settings);
		assert.equal((await db.prepare("SELECT enabled FROM finance_category_rules_v2 WHERE id='2'").first()).enabled, 0);
	} finally {
		await mf.dispose();
	}
});
test('D1 preview cannot apply if legacy data changed before batch; no partial catalog, can replan', async () => {
	const { db, mf } = await fixture();
	try {
		const source = await readLegacyMigrationSource(db);
		await db.prepare('UPDATE movements SET amount=-36 WHERE source_row=1').run();
		assert.equal((await applyLegacyImport(db, 'u', source, choices)).status, 'source_changed');
		assert.equal(await readCatalog(db, 'u'), null);
		assert.equal((await db.prepare('SELECT count(*) n FROM finance_catalog_imports_v2').first()).n, 0);
		const updated = await readLegacyMigrationSource(db);
		assert.equal((await applyLegacyImport(db, 'u', updated, choices)).status, 'applied');
		assert.equal((await readCategoryTotals(db, 'u', '2026-10-01', '2026-11-01'))[0].cents, 3600);
	} finally {
		await mf.dispose();
	}
});

test('D1 rolls back receipt and catalog on a late link failure; identical concurrent retries converge', async () => {
	const { db, mf } = await fixture();
	try {
		const source = await readLegacyMigrationSource(db);
		await db
			.prepare(
				"CREATE TRIGGER reject_test_link BEFORE INSERT ON finance_movement_category_v2 WHEN NEW.movement_source_row=2 BEGIN SELECT RAISE(ABORT,'synthetic failure'); END",
			)
			.run();
		await assert.rejects(applyLegacyImport(db, 'u', source, choices), /synthetic failure/i);
		assert.equal(await readCatalog(db, 'u'), null);
		assert.equal((await db.prepare('SELECT count(*) n FROM finance_catalog_imports_v2').first()).n, 0);
		assert.equal((await db.prepare('SELECT count(*) n FROM finance_categories_v2').first()).n, 0);
		await db.prepare('DROP TRIGGER reject_test_link').run();
		const r = await Promise.all([applyLegacyImport(db, 'u', source, choices), applyLegacyImport(db, 'u', source, choices)]);
		assert.deepEqual(r, [
			{ status: 'applied', revision: 1 },
			{ status: 'applied', revision: 1 },
		]);
		assert.equal((await db.prepare('SELECT count(*) n FROM finance_movement_category_v2').first()).n, 3);
	} finally {
		await mf.dispose();
	}
});
test('10,000 synthetic movements: migration has exact counts and independently known integer totals', async () => {
	const { db, mf } = await fixture();
	try {
		await db
			.prepare(
				`WITH RECURSIVE n(i) AS (SELECT 4 UNION ALL SELECT i+1 FROM n WHERE i<10000) INSERT INTO movements SELECT i,'Benzina',-0.01,'','','','2026-10-15','Trade Republic','Eseguito','Spesa' FROM n`,
			)
			.run();
		const start = performance.now();
		const source = await readLegacyMigrationSource(db);
		const readMs = performance.now() - start;
		const imported = performance.now();
		assert.equal((await applyLegacyImport(db, 'u', source, choices)).status, 'applied');
		const importMs = performance.now() - imported;
		assert.equal((await db.prepare('SELECT count(*) n FROM finance_movement_category_v2').first()).n, 10000);
		const totals = await readCategoryTotals(db, 'u', '2026-10-01', '2026-11-01');
		assert.equal(totals.find((t) => t.name === 'Benzina').cents, 13497);
		assert.equal(totals.find((t) => t.name === 'Oggetti').cents, 800);
		console.log(`10k local Workerd: source ${readMs.toFixed(1)} ms, atomic import ${importMs.toFixed(1)} ms`);
	} finally {
		await mf.dispose();
	}
});

test('receipt/catalog read interleaving cannot misreport an identical committed import', async () => {
	const { db, mf } = await fixture();
	try {
		const source = await readLegacyMigrationSource(db);
		let interleaved = false;
		const racing = {
			prepare: db.prepare.bind(db),
			async batch(statements) {
				const result = await db.batch(statements);
				if (!interleaved) {
					interleaved = true;
					assert.deepEqual(await applyLegacyImport(db, 'u', source, choices), { status: 'applied', revision: 1 });
				}
				return result;
			},
		};
		assert.deepEqual(await applyLegacyImport(racing, 'u', source, choices), { status: 'applied', revision: 1 });
		assert.equal((await db.prepare('SELECT count(*) n FROM finance_movement_category_v2').first()).n, 3);
	} finally {
		await mf.dispose();
	}
});
