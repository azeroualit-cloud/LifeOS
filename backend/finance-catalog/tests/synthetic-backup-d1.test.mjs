import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { randomUUID } from 'node:crypto';
import { initializeLegacySyntheticDB } from '../local/schema.mjs';
import { backupSynthetic, restoreSynthetic } from '../local/synthetic-backup.mjs';
const fresh = async () => {
	const mf = new Miniflare(
		convertV4MiniflareOptions({
			modules: true,
			script: 'export default {fetch(){return new Response("synthetic backup")}}',
			compatibilityDate: '2026-12-01',
			d1Databases: { DB: 'synthetic-backup-' + randomUUID() },
			d1Persist: false,
		}),
	);
	return { mf, db: await mf.getD1Database('DB') };
};
test('logical backup restores exact legacy rows, schema, sequence on a NEW D1; original writes are not rolled back', async () => {
	const src = await fresh(),
		dst = await fresh();
	try {
		await initializeLegacySyntheticDB(src.db);
		await src.db.batch([
			src.db.prepare("INSERT INTO os_tasks(title) VALUES('sequence gap')"),
			src.db.prepare("DELETE FROM os_tasks WHERE title='sequence gap'"),
		]);
		const backup = await backupSynthetic(src.db);
		assert.ok(backup.hash.match(/^[a-f0-9]{64}$/));
		await src.db.prepare("INSERT INTO movements(source_row,category,amount) VALUES(3,'Benzina',-10)").run();
		await assert.rejects(restoreSynthetic(src.db, backup), /empty/i);
		await assert.rejects(restoreSynthetic(dst.db, { ...backup, hash: 'invalid' }), /checksum/i);
		await restoreSynthetic(dst.db, backup);
		const restored = await backupSynthetic(dst.db);
		assert.equal(restored.hash, backup.hash);
		assert.equal((await src.db.prepare('SELECT COUNT(*) n FROM movements').first()).n, 3);
		assert.equal((await dst.db.prepare('SELECT COUNT(*) n FROM movements').first()).n, 2);
		await dst.db.prepare("INSERT INTO os_tasks(title) VALUES('after restore')").run();
		assert.equal((await dst.db.prepare("SELECT id FROM os_tasks WHERE title='after restore'").first()).id, 3);
		assert.deepEqual((await dst.db.prepare('PRAGMA foreign_key_check').all()).results, []);
	} finally {
		await src.mf.dispose();
		await dst.mf.dispose();
	}
});
