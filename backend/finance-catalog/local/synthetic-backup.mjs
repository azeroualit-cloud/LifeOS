import { createHash } from 'node:crypto';
const schemaQuery =
	"SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND sql IS NOT NULL ORDER BY type,name";
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const ident = (name) => {
	if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw Error('Unsupported identifier');
	return '"' + name + '"';
};
// Offline logical rehearsal, never mounted on HTTP and never accepts a remote
// binding. The fixture is synthetic and quiescent; actual Cloudflare Time
// Travel restore is a separate release gate.
export async function backupSynthetic(db) {
	const marker = await db.prepare('SELECT id,kind FROM lifeos_stage_identity').all();
	if (marker.results.length !== 1 || marker.results[0].id !== 'lifeos-rework-1224-synthetic' || marker.results[0].kind !== 'synthetic')
		throw Error('Unverified synthetic database');
	const schema = (await db.prepare(schemaQuery).all()).results;
	const tables = schema.filter((x) => x.type === 'table');
	const sequence = await db.prepare("SELECT name FROM sqlite_schema WHERE name='sqlite_sequence'").first();
	const results = await db.batch([
		...tables.map((t) => db.prepare('SELECT * FROM ' + ident(t.name) + ' ORDER BY rowid')),
		...(sequence ? [db.prepare('SELECT name,seq FROM sqlite_sequence ORDER BY name')] : []),
	]);
	const rows = tables.map((t, i) => ({ name: t.name, rows: results[i].results }));
	const data = { schema, rows, sequences: sequence ? results.at(-1).results : [] };
	if (Buffer.byteLength(JSON.stringify(data)) > 2_000_000) throw Error('Synthetic backup exceeds rehearsal limit');
	return { data, hash: digest(data) };
}
export async function restoreSynthetic(db, backup) {
	if (!backup?.data || backup.hash !== digest(backup.data)) throw Error('Backup checksum mismatch');
	const existing = (await db.prepare(schemaQuery).all()).results;
	if (existing.length) throw Error('Restore requires an empty destination database');
	const { schema, rows, sequences } = backup.data;
	const marker = rows.find((x) => x.name === 'lifeos_stage_identity')?.rows;
	if (marker?.length !== 1 || marker[0].id !== 'lifeos-rework-1224-synthetic' || marker[0].kind !== 'synthetic')
		throw Error('Unverified synthetic backup');
	const batch = [db.prepare('PRAGMA defer_foreign_keys=ON')];
	for (const item of schema.filter((x) => x.type === 'table')) batch.push(db.prepare(item.sql));
	for (const table of rows)
		for (const row of table.rows) {
			const cols = Object.keys(row);
			batch.push(
				db
					.prepare('INSERT INTO ' + ident(table.name) + '(' + cols.map(ident).join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')')
					.bind(...cols.map((c) => row[c])),
			);
		}
	if (sequences.length) {
		batch.push(db.prepare('DELETE FROM sqlite_sequence'));
		for (const item of sequences) batch.push(db.prepare('INSERT INTO sqlite_sequence(name,seq) VALUES(?,?)').bind(item.name, item.seq));
	}
	for (const item of schema.filter((x) => x.type !== 'table')) batch.push(db.prepare(item.sql));
	await db.batch(batch);
	const check = await backupSynthetic(db);
	if (check.hash !== backup.hash) throw Error('Restored data checksum mismatch');
	return { hash: check.hash };
}
