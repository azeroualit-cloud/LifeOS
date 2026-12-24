import { typedD1Batches } from './d1-typed-transport.mjs';
import { openBackupClone, sqliteAdapter } from './sqlite-clone.mjs';
import { applyBackupCloneMigrations } from './migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../application/import-legacy.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { readLegacyBudgetSource, applyBudgetMigration } from '../../finance-budget/application/migrate.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const folder = process.argv[2];
if (!folder) throw Error('Verified private backup required');
const decisions = async (name) => JSON.parse(await readFile(join(folder, name), 'utf8'));
const dataset = randomUUID(),
	principal = 'nas:' + dataset,
	batches = [];
const c = openBackupClone(folder, {
	candidateName: 'migration-candidate-release-' + dataset + '.sqlite',
	capture: (batch) => batches.push(batch),
});
let verifier;
const fingerprints = (db) =>
	Object.fromEntries(
		db
			.prepare(
				"SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name<>'lifeos_clone_identity' ORDER BY name",
			)
			.all()
			.map(({ name }) => {
				const rows = db.prepare('SELECT * FROM "' + name.replaceAll('"', '""') + '" ORDER BY rowid').all();
				return [name, { count: rows.length, sha: createHash('sha256').update(JSON.stringify(rows)).digest('hex') }];
			}),
	);
try {
	const before = fingerprints(c.db);
	await applyBackupCloneMigrations(c.adapter, c.expectedHash);
	const catalog = await applyLegacyImport(
		c.adapter,
		principal,
		await readLegacyMigrationSource(c.adapter),
		await decisions('catalog-decisions-private.json'),
	);
	assert.equal(catalog.status, 'applied');
	const budget = await applyBudgetMigration(
		c.adapter,
		principal,
		await readLegacyBudgetSource(c.adapter),
		await readCatalog(c.adapter, principal),
		await decisions('budget-decisions-private.json'),
	);
	assert.equal(budget.status, 'applied');
	// Publishable identity only after imports; guard all derived rows and labels.
	await c.adapter.batch([
		c.adapter.prepare('CREATE TABLE lifeos_release_identity(id TEXT PRIMARY KEY,kind TEXT NOT NULL,principal TEXT NOT NULL)'),
		c.adapter
			.prepare(
				"INSERT INTO lifeos_release_identity SELECT ?,'production',? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=1) AND EXISTS(SELECT 1 FROM finance_budget_profile_v2 WHERE account_id=? AND source_complete=1) AND (SELECT COUNT(*) FROM finance_movement_category_v2 WHERE account_id=?)=(SELECT COUNT(*) FROM movements)",
			)
			.bind(dataset, principal, principal, principal, principal),
	]);
	assert.equal(c.db.prepare('SELECT COUNT(*) n FROM lifeos_release_identity').get().n, 1);
	const after = fingerprints(c.db);
	for (const [name, value] of Object.entries(before)) assert.deepEqual(after[name], value, 'Legacy table changed ' + name);
	assert.equal(c.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
	assert.deepEqual(c.db.prepare('PRAGMA foreign_key_check').all(), []);
	// Independently replay the exact parameterized batches on a second untouched
	// copy, not the database on which the plan was generated.
	verifier = openBackupClone(folder, { candidateName: 'migration-candidate-replay-' + dataset + '.sqlite' });
	const transportBatches = typedD1Batches(batches);
	for (const batch of transportBatches) {
		for (const s of batch) assert.ok(!/lifeos_clone_identity|lifeos_stage_identity/i.test(s.sql), 'Local fixture guard leaked');
		await verifier.adapter.batch(batch.map((s) => verifier.adapter.prepare(s.sql).bind(...s.params)));
	}
	assert.deepEqual(fingerprints(verifier.db), after);
	assert.equal(verifier.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
	assert.deepEqual(verifier.db.prepare('PRAGMA foreign_key_check').all(), []);
	const path = join(folder, 'cutover-migration-private-' + dataset + '.json');
	const payload = {
		version: 1,
		dataset,
		principal,
		backupHash: c.expectedHash,
		batches: transportBatches,
		legacyFingerprints: before,
		resultFingerprints: after,
	};
	await writeFile(path, JSON.stringify(payload, null, 2), { flag: 'wx' });
	console.log(
		JSON.stringify(
			{
				batches: batches.length,
				statements: batches.flat().length,
				legacyTables: Object.keys(before).length,
				legacyRows: Object.values(before).reduce((n, r) => n + r.count, 0),
				identityVerified: true,
				exactReplay: true,
				typedRestReplay: true,
				maxParamBytes: Math.max(...batches.flatMap((b) => b.flatMap((s) => s.params.map((v) => Buffer.byteLength(String(v)))))),
			},
			null,
			2,
		),
	);
} finally {
	verifier?.close();
	c.close();
}
