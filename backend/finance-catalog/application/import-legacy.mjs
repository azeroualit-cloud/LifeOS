import { planLegacyCatalog } from './legacy-plan.mjs';
import { commitImport, importState } from '../infrastructure/import-write.mjs';
// Offline staging import only, never registered on the network-facing controller.
export async function applyLegacyImport(db, principal, source, decisions) {
	if (typeof principal !== 'string' || !principal.trim()) throw Error('Missing staging principal');
	const plan = await planLegacyCatalog(source, decisions);
	if (!plan.ready) return { status: 'blocked', issues: plan.issues };
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({ source, plan })));
	const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
	const result = (receipt) =>
		receipt.plan_hash === hash ? { status: 'applied', revision: receipt.revision } : { status: 'import_conflict' };
	const before = await importState(db, principal);
	if (before.receipt) return result(before.receipt);
	if (before.initialized) return { status: 'already_initialized' };
	const stored = await commitImport(db, principal, hash, source, plan);
	if (stored) return result(stored);
	// A concurrent atomic import can commit after the write attempt. Re-read both together.
	const after = await importState(db, principal);
	if (after.receipt) return result(after.receipt);
	return { status: after.initialized ? 'already_initialized' : 'source_changed' };
}
