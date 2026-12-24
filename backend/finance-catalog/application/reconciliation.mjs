import { allowedCategoryKinds } from '../../finance-ledger/domain/movement-kind.mjs';
import { validateCatalog } from '../domain/catalog.mjs';
const safeAdd = (a, b) => {
	const total = a + b;
	if (!Number.isSafeInteger(total)) throw Error('Unsafe cents total');
	return total;
};
// Dry run only. Existing classifier output is historical evidence, not an instruction to reclassify.
export function planReconciliation(catalog, rows, fallbackByType = {}) {
	if (catalog?.version !== 2 || !Number.isSafeInteger(catalog.revision) || catalog.revision < 0) throw Error('Invalid catalog revision');
	validateCatalog({ ...catalog, version: 1 });
	const keys = new Map();
	const categories = new Map(catalog.categories.map((c) => [c.id, c]));
	for (const category of catalog.categories) for (const key of category.legacyKeys) keys.set(key, category.id);
	const seen = new Set(),
		resolved = [],
		unresolved = [];
	let totalCents = 0,
		resolvedCents = 0,
		unresolvedCents = 0;
	for (const row of rows) {
		if (!Number.isSafeInteger(row.sourceRow) || row.sourceRow <= 0 || seen.has(row.sourceRow))
			throw Error('Invalid or duplicate ledger identity');
		seen.add(row.sourceRow);
		if (!Number.isSafeInteger(row.cents)) throw Error('Invalid cents');
		totalCents = safeAdd(totalCents, row.cents);
		if (
			typeof row.rawKey !== 'string' ||
			(row.detailKey !== null && typeof row.detailKey !== 'string') ||
			typeof row.manual !== 'boolean' ||
			typeof row.projectionCurrent !== 'boolean'
		)
			throw Error('Invalid historical source');
		let reason = null,
			label = row.detailKey ?? row.rawKey,
			categoryId = keys.get(label);
		if (row.detailKey !== null && !row.projectionCurrent) reason = 'stale_projection';
		else if (
			row.manual &&
			row.detailKey !== null &&
			row.rawKey !== row.detailKey &&
			(!keys.has(row.rawKey) || keys.get(row.rawKey) !== categoryId)
		)
			reason = 'manual_projection_conflict';
		else if (!categoryId) reason = 'unknown_legacy_key';
		// If a typed legacy row's report classification contradicts its ledger
		// type, prefer the exact raw identity if compatible; otherwise require
		// an explicit structural fallback. Never change its stored label/cents.
		if (!reason && row.type !== undefined) {
			const allowed = allowedCategoryKinds(row.type, row.cents);
			if (!allowed.includes(categories.get(categoryId)?.kind)) {
				const rawId = keys.get(row.rawKey),
					fallback = fallbackByType[row.type];
				if (allowed.includes(categories.get(rawId)?.kind)) categoryId = rawId;
				else if (allowed.includes(categories.get(fallback)?.kind)) categoryId = fallback;
				else reason = 'movement_kind_conflict';
			}
		}
		if (reason) {
			unresolved.push({ sourceRow: row.sourceRow, rawKey: row.rawKey, detailKey: row.detailKey, cents: row.cents, reason });
			unresolvedCents = safeAdd(unresolvedCents, row.cents);
			continue;
		}
		resolved.push({
			sourceRow: row.sourceRow,
			categoryId,
			labelAtWrite: label,
			provenance: row.manual ? 'manual' : 'legacy',
			revision: catalog.revision,
			cents: row.cents,
		});
		resolvedCents = safeAdd(resolvedCents, row.cents);
	}
	return {
		resolved,
		unresolved,
		coverage: {
			count: rows.length,
			resolvedCount: resolved.length,
			unresolvedCount: unresolved.length,
			totalCents,
			resolvedCents,
			unresolvedCents,
			complete: unresolved.length === 0,
		},
	};
}
