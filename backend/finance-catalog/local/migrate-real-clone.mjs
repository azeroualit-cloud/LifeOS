import { openBackupClone } from './sqlite-clone.mjs';
import { applyBackupCloneMigrations } from './migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../application/import-legacy.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { readLegacyBudgetSource, applyBudgetMigration } from '../../finance-budget/application/migrate.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const folder = process.argv[2];
if (!folder) throw Error('Private verified backup directory required');
const c = openBackupClone(folder),
	{ db, adapter } = c,
	principal = 'nas:' + randomUUID();
const privateJson = async (name) => JSON.parse(await readFile(join(folder, name), 'utf8'));
const hashes = () => {
	const result = {};
	for (const { name } of db
		.prepare(
			"SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name<>'lifeos_clone_identity' ORDER BY name",
		)
		.all()) {
		const rows = db.prepare('SELECT * FROM "' + name.replaceAll('"', '""') + '" ORDER BY rowid').all();
		result[name] = { count: rows.length, sha: createHash('sha256').update(JSON.stringify(rows)).digest('hex') };
	}
	return result;
};
try {
	const before = hashes();
	const schema = await applyBackupCloneMigrations(adapter, c.expectedHash);
	const catalogDecisions = await privateJson('catalog-decisions-private.json');
	const source = await readLegacyMigrationSource(adapter);
	const imported = await applyLegacyImport(adapter, principal, source, catalogDecisions);
	assert.equal(imported.status, 'applied');
	const catalog = await readCatalog(adapter, principal);
	const budgetSource = await readLegacyBudgetSource(adapter);
	const budget = await applyBudgetMigration(adapter, principal, budgetSource, catalog, await privateJson('budget-decisions-private.json'));
	assert.equal(budget.status, 'applied');
	const after = hashes();
	// Preserve every legacy table exactly. Reference revision rows are already
	// present in the real export; no mutation to any existing journal or data.
	for (const [name, hash] of Object.entries(before)) assert.deepEqual(after[name], hash, 'Legacy rows changed in ' + name);
	const counts = db.prepare('SELECT COUNT(*) n FROM finance_movement_category_v2').get().n;
	const oldCount = before.movements.count;
	assert.equal(counts, oldCount);
	assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
	assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
	const report = {
		schema,
		imported,
		budget,
		originalTables: Object.keys(before).length,
		legacyRows: Object.values(before).reduce((n, r) => n + r.count, 0),
		classified: counts,
		unchangedLegacyTables: true,
		integrity: true,
		foreignKeys: 0,
		principal,
	};
	await writeFile(join(folder, 'migration-rehearsal-private.json'), JSON.stringify(report, null, 2));
	console.log(JSON.stringify({ ...report, principal: undefined }, null, 2));
} catch (e) {
	console.error('Private clone migration failed:', e.message);
	process.exitCode = 1;
} finally {
	c.close();
}
