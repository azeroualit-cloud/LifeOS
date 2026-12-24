import { stableJSON } from '../common/canonical-json.mjs';
import { legacyPersonalSettings } from './legacy-settings.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { personalDocument, personalToken } from './write.mjs';
import { legacyEntryOps, identityPredicate, identityWrite } from './identity.mjs';
import { sha256 } from '../common/hash.mjs';

export async function legacyPersonalEvents(db, principal, scope, ops, proof) {
	if (!Array.isArray(ops) || !ops.length || ops.length > 100) throw Error('Invalid personal event operations');
	const protectedUpdate = ops.some((o) => o?.op !== 'add');
	if (protectedUpdate && (!proof || !/^[a-f0-9]{64}$/.test(proof.expectedToken ?? ''))) throw Error('Personal event revision required');
	if ((protectedUpdate || proof !== undefined) && !/^[-\w]{8,80}$/.test(proof?.requestId ?? ''))
		throw Error('Invalid personal event request');
	const rid = 'legacy-event:' + (proof?.requestId ?? crypto.randomUUID()),
		signature = await sha256(stableJSON({ ops, proof: proof ?? null }));
	const receipt = db.prepare('SELECT fingerprint,result FROM personal_event_v2_receipts WHERE request_id=?').bind(rid);
	const reply = async (missing) => ({ ...(await legacyPersonalSettings(db, principal, scope, 'private-log')), saved: true, missing });
	for (let attempt = 0; attempt < 5; attempt++) {
		const [owners, rows, identities, prior, typeRows] = await db.batch([
			db.prepare(scopeQuery),
			db.prepare("SELECT doc,modified FROM web_settings WHERE key='private-log'"),
			db.prepare('SELECT * FROM personal_event_identity'),
			receipt,
			db.prepare("SELECT doc,modified FROM web_settings WHERE key='event-types'"),
		]);
		requireSinglePrincipal(scope, owners.results, principal);
		if (prior.results[0]) {
			if (prior.results[0].fingerprint !== signature) throw Error('Personal event request conflict');
			return reply(JSON.parse(prior.results[0].result).missing ?? []);
		}
		const source = rows.results[0],
			doc = personalDocument(source),
			initial = new Map(identities.results.map((r) => [r.id, r]));
		if (protectedUpdate && (await personalToken(source, principal)) !== proof.expectedToken) throw Error('Stale personal event revision');
		const next = await legacyEntryOps(doc, initial, ops),
			text = JSON.stringify(next.doc),
			changed = JSON.stringify(doc) !== text;
		if (text.length > 400000) throw Error('Invalid personal event size');
		if (protectedUpdate && next.missing.length) throw Error('Personal event missing');
		const types = typeRows.results[0],
			previous = new Map(doc.entries.map((e) => [e.id, e.type ?? 'incontro']));
		const newTypes = new Set(
			next.doc.entries.filter((e) => e.type && e.type !== 'incontro' && previous.get(e.id) !== e.type).map((e) => e.type),
		);
		if (newTypes.size) {
			const list = types ? JSON.parse(types.doc).types : [];
			if (!Array.isArray(list) || [...newTypes].some((id) => !list.some((t) => t.id === id && !t.archived)))
				throw Error('Invalid personal event type');
		}
		if (!changed && !next.changes.length && !proof) return reply(next.missing);
		const gate = crypto.randomUUID(),
			guard = 'EXISTS(SELECT 1 FROM personal_event_v2_receipts WHERE request_id=? AND gate=?)';
		const checks = [
				source
					? "EXISTS(SELECT 1 FROM web_settings WHERE key='private-log' AND doc IS ? AND modified IS ?)"
					: "NOT EXISTS(SELECT 1 FROM web_settings WHERE key='private-log')",
			],
			args = source ? [source.doc, source.modified] : [];
		if (newTypes.size) {
			checks.push(
				types
					? "EXISTS(SELECT 1 FROM web_settings WHERE key='event-types' AND doc IS ? AND modified IS ?)"
					: "NOT EXISTS(SELECT 1 FROM web_settings WHERE key='event-types')",
			);
			if (types) args.push(types.doc, types.modified);
		}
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
				.bind(rid, signature, JSON.stringify({ status: 'applied', missing: next.missing }), gate, principal, ...args),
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
			return reply(next.missing);
	}
	throw Error('Personal event document changed');
}
