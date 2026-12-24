import { planLegacyCatalog } from './legacy-plan.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { commitImport, importReceipt } from '../infrastructure/import-write.mjs';
// Offline staging import only, never registered on the network-facing controller.
export async function applyLegacyImport(db, principal, source, decisions) {
	if (typeof principal !== 'string' || !principal.trim()) throw Error('Missing staging principal');
	const plan = await planLegacyCatalog(source, decisions);
	if (!plan.ready) return { status: 'blocked', issues: plan.issues };
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify({ source, plan })));
	const hash = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
	const receipt = await importReceipt(db, principal);
	if (receipt) return receipt.plan_hash === hash ? { status: 'applied', revision: receipt.revision } : { status: 'import_conflict' };
	if (await readCatalog(db, principal)) return { status: 'already_initialized' };
	const stored = await commitImport(db, principal, hash, source, plan);
	if (stored) return stored.plan_hash === hash ? { status: 'applied', revision: stored.revision } : { status: 'import_conflict' };
	return { status: (await readCatalog(db, principal)) ? 'already_initialized' : 'source_changed' };
}
