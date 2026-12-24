import { normalizeCreate, policyFor, movementRows, legacyFingerprint } from '../domain/create.mjs';
import { readCatalog } from '../../finance-catalog/infrastructure/read.mjs';
import { sha256 } from '../../finance-catalog/infrastructure/movement-fingerprint.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../finance-catalog/infrastructure/ledger-scope.mjs';
import { createReceipt, latestSnapshot, commitCreate } from '../infrastructure/create-write.mjs';
const result = (r, hash) =>
	r.request_hash === hash ? { status: 'applied', rowIds: JSON.parse(r.row_ids_json) } : { status: 'request_conflict' };
const kinds = { Spesa: ['expense'], Entrata: ['income'], Rimborso: ['expense', 'income'], Trasferimento: ['transfer'] };
export async function createTransaction(db, principal, request, scope, today, legacyOverride, routeWrite) {
	const input = normalizeCreate(request, today),
		[owners] = await db.batch([db.prepare(scopeQuery)]);
	requireSinglePrincipal(scope, owners.results, principal);
	const hash = await sha256(JSON.stringify({ input, legacyOverride: legacyOverride ?? null })),
		previous = await createReceipt(db, principal, input.requestId);
	if (previous) return result(previous, hash);
	const catalog = await readCatalog(db, principal);
	if (catalog.revision !== input.expectedRevision) {
		const concurrent = await createReceipt(db, principal, input.requestId);
		return concurrent ? result(concurrent, hash) : { status: 'stale' };
	}
	const category = catalog.categories.find((c) => c.id === input.categoryId);
	if (
		!category ||
		category.archived ||
		!kinds[input.type].includes(category.kind) ||
		!catalog.groups.some((g) => g.id === category.groupId && !g.archived)
	)
		throw Error('Invalid active category for movement');
	const refundRole =
		input.type === 'Entrata' &&
		input.budgetTreatment !== 'auto' &&
		!!(await db
			.prepare("SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='refund'")
			.bind(principal, category.id)
			.first());
	const policy = policyFor(input, refundRole);
	let snapshot = null;
	if (input.includedInSnapshot) {
		snapshot = await latestSnapshot(db, input.account);
		if (!snapshot || input.date > snapshot.as_of_day) throw Error('Invalid snapshot date');
	}
	const rows = movementRows(input, category.name, crypto.randomUUID()),
		legacyHash = legacyOverride ?? legacyFingerprint(input, category.name, policy);
	const stored = await commitCreate(db, principal, input, hash, category, rows, policy, legacyHash, snapshot, undefined, routeWrite);
	if (stored) return result(stored, hash);
	const [legacy] = await db.batch([db.prepare('SELECT 1 FROM finance_write_requests WHERE id=?').bind(input.requestId)]);
	return { status: legacy.results.length ? 'legacy_request_exists' : 'stale' };
}
