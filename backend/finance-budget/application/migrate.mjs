import { readCatalog } from '../../finance-catalog/infrastructure/read.mjs';
import { sha256 } from '../../common/hash.mjs';
import { planBudgetMigration } from './migration-plan.mjs';
import { readLegacyBudgetSource, budgetImportReceipt, commitBudgetMigration } from '../infrastructure/import-write.mjs';
export { readLegacyBudgetSource };
// Offline isolated migration only; not mounted in HTTP.
export async function applyBudgetMigration(db, principal, source, catalog, decisions) {
	if (typeof principal !== 'string' || !principal.trim()) throw Error('Missing staging principal');
	const plan = planBudgetMigration(source, catalog, decisions);
	if (!plan.ready) return { status: 'blocked', issues: plan.issues };
	const hash = await sha256(JSON.stringify({ source, plan })),
		prior = await budgetImportReceipt(db, principal);
	if (prior)
		return prior.plan_hash === hash ? { status: 'applied', profileRevision: prior.profile_revision } : { status: 'import_conflict' };
	const current = await readCatalog(db, principal);
	if (JSON.stringify(current) !== JSON.stringify(catalog)) return { status: 'catalog_changed' };
	const receipt = await commitBudgetMigration(db, principal, hash, source, plan);
	if (receipt)
		return receipt.plan_hash === hash ? { status: 'applied', profileRevision: receipt.profile_revision } : { status: 'import_conflict' };
	const [profile] = await db.batch([db.prepare('SELECT 1 FROM finance_budget_profile_v2 WHERE account_id=?').bind(principal)]);
	return { status: profile.results.length ? 'already_initialized' : 'source_changed' };
}
