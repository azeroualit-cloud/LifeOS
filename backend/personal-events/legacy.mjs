import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { personalDocument } from './write.mjs';
import { legacyEntryOps, identityPredicate, identityWrite } from './identity.mjs';
import { sha256 } from '../common/hash.mjs';

export async function legacyPersonalEvents(db, principal, scope, ops) {
	if (!Array.isArray(ops) || !ops.length || ops.length > 100) throw Error('Invalid personal event operations');
	for (let attempt = 0; attempt < 5; attempt++) {
		const [owners, rows, identities] = await db.batch([
			db.prepare(scopeQuery),
			db.prepare("SELECT doc,modified FROM web_settings WHERE key='private-log'"),
			db.prepare('SELECT * FROM personal_event_identity'),
		]);
		requireSinglePrincipal(scope, owners.results, principal);
		const source = rows.results[0],
			doc = personalDocument(source),
			initial = new Map(identities.results.map((r) => [r.id, r]));
		const next = await legacyEntryOps(doc, initial, ops),
			text = JSON.stringify(next.doc),
			changed = JSON.stringify(doc) !== text;
		if (text.length > 400000) throw Error('Invalid personal event size');
		if (!changed && !next.changes.length) return { saved: true, doc, modified: source?.modified ?? 0, missing: next.missing };
		const rid = crypto.randomUUID(),
			gate = crypto.randomUUID(),
			signature = await sha256(JSON.stringify(ops)),
			guard = 'EXISTS(SELECT 1 FROM personal_event_v2_receipts WHERE request_id=? AND gate=?)';
		const checks = [
				source
					? "EXISTS(SELECT 1 FROM web_settings WHERE key='private-log' AND doc IS ? AND modified IS ?)"
					: "NOT EXISTS(SELECT 1 FROM web_settings WHERE key='private-log')",
			],
			args = source ? [source.doc, source.modified] : [];
		for (const id of next.touched) {
			const p = identityPredicate(id, initial.get(id));
			checks.push(p.sql);
			args.push(...p.args);
		}
		const stamp = changed ? Math.max(Date.now(), Number(source?.modified ?? 0) + 1) : (source?.modified ?? 0);
		const steps = [
			db
				.prepare(
					'INSERT OR IGNORE INTO personal_event_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ' +
						checks.join(' AND '),
				)
				.bind(rid, signature, '{"status":"applied"}', gate, principal, ...args),
		];
		if (changed)
			steps.push(
				db
					.prepare(
						"INSERT INTO web_settings(key,doc,modified) SELECT 'private-log',?,? WHERE " +
							guard +
							' ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=excluded.modified',
					)
					.bind(text, stamp, rid, gate),
			);
		for (const row of next.changes) steps.push(identityWrite(db, row, guard, rid, gate));
		await db.batch(steps);
		if (await db.prepare('SELECT 1 FROM personal_event_v2_receipts WHERE request_id=? AND gate=?').bind(rid, gate).first())
			return { saved: true, doc: next.doc, modified: stamp, missing: next.missing };
	}
	throw Error('Personal event document changed');
}
