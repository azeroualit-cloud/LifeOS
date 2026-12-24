import { createTransaction } from './create.mjs';
import { normalizeCreate, policyFor } from '../domain/create.mjs';
import { readCatalog } from '../../finance-catalog/infrastructure/read.mjs';
const kind = { Spesa: ['expense'], Entrata: ['income'], Rimborso: ['expense', 'income'], Trasferimento: ['transfer'] };
function cents(value) {
	const n = Number(value),
		c = Math.round(n * 100);
	if (!Number.isFinite(n) || !Number.isSafeInteger(c) || c <= 0 || c > 100000000 || Math.abs(c / 100 - n) > 1e-8)
		throw Error('Invalid legacy amount');
	return c;
}
// Callback AFTER the trusted expenseRouting service has selected destination,
// never a raw dispatcher for plan payments/utility settlement. Preserves the
// old legacy request fingerprint for retries even if the category was renamed.
export async function recordLegacyTransaction(db, principal, payload, scope, today, routeWrite) {
	if (scope !== 'single-principal') throw Error('Unverified ledger scope');
	if (payload?.expenseDestination === 'plan') throw Error('Plan transaction requires plan service');
	const catalog = await readCatalog(db, principal);
	if (!catalog) throw Error('Catalog not initialized');
	const requestId = String(payload.requestId || crypto.randomUUID()),
		rawName = String(payload.category || 'Altro'),
		categoryName = rawName.trim();
	const amountCents = cents(payload.amount),
		recoveryMonths = Array.isArray(payload.recoveryMonths)
			? payload.recoveryMonths
			: String(payload.recoveryMonths || '')
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean);
	const candidate = {
		requestId,
		expectedRevision: catalog.revision,
		type: payload.type,
		account: payload.account,
		counterpart: payload.counterpart ?? '',
		name: String(payload.name || '')
			.trim()
			.slice(0, 120),
		date: payload.date,
		amountCents,
		categoryId: 'pending',
		months: Number(payload.months ?? 1),
		note: String(payload.note || '').slice(0, 200),
		includedInSnapshot: !!payload.includedInSnapshot,
		budgetTreatment: payload.budgetTreatment || 'auto',
		recoveryMonths,
		...(payload.recoveryAmount == null || payload.recoveryAmount === '' ? {} : { recoveryAmountCents: cents(payload.recoveryAmount) }),
	};
	const normalized = normalizeCreate(candidate, today),
		// Receipt fingerprint is checked before current role validation; actual new write still validates role in createTransaction.
		policy = policyFor(normalized, true);
	const legacyHash = JSON.stringify({
		type: payload.type,
		amount: amountCents / 100,
		day: normalized.date,
		name: normalized.name,
		account: payload.account,
		category: payload.category || 'Altro',
		months: payload.months || 1,
		counterpart: payload.counterpart || '',
		note: payload.note || '',
		snapshot: !!payload.includedInSnapshot,
		policy,
		...(payload.categoryId == null && payload.expectedRevision == null
			? {}
			: { categoryId: payload.categoryId, expectedRevision: payload.expectedRevision }),
	});
	const [receipt, missing] = await db.batch([
		db.prepare('SELECT fingerprint FROM finance_write_requests WHERE id=?').bind(requestId),
		db
			.prepare(
				`SELECT COUNT(*) n FROM movements m LEFT JOIN finance_movement_category_v2 link ON link.movement_source_row=m.source_row AND link.account_id=? WHERE m.import_id IN (?,?) AND link.category_id IS NULL`,
			)
			.bind(principal, 'APP-' + requestId, 'APP-' + requestId + '-PAIR'),
	]);
	if (receipt.results.length) {
		if (receipt.results[0].fingerprint !== legacyHash) throw Error('Request already used with different data');
		if (missing.results[0].n > 0) throw Error('Legacy movement lacks canonical category');
		return true;
	}
	const eligible = catalog.categories.filter(
		(c) => !c.archived && kind[payload.type]?.includes(c.kind) && catalog.groups.some((g) => g.id === c.groupId && !g.archived),
	);
	let matches = eligible.filter((c) => c.name === categoryName || c.legacyKeys.includes(categoryName));
	if (payload.categoryId != null || payload.expectedRevision != null) {
		if (payload.expectedRevision !== catalog.revision) throw Error('Stale catalog revision');
		matches = matches.filter((c) => c.id === payload.categoryId);
	} else if (payload.type === 'Trasferimento' && matches.length === 0 && eligible.length === 1) matches = eligible;
	if (matches.length !== 1) throw Error('Invalid or ambiguous canonical category; refresh');
	const reply = await createTransaction(db, principal, { ...candidate, categoryId: matches[0].id }, scope, today, legacyHash, routeWrite);
	if (reply.status !== 'applied') throw Error('Request not applied: ' + reply.status);
	return true;
}
