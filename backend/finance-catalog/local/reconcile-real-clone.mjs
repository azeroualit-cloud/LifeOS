import { DatabaseSync } from 'node:sqlite';
import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { readLegacyMigrationSource } from '../infrastructure/legacy-source.mjs';
import { planLegacyCatalog } from '../application/legacy-plan.mjs';
import { readLegacyBudgetSource } from '../../finance-budget/application/migrate.mjs';
import { planBudgetMigration } from '../../finance-budget/application/migration-plan.mjs';
const filepath = process.argv[2];
if (!filepath) throw Error('Local clone path required');
const db = new DatabaseSync(filepath, { readOnly: true });
const adapter = {
	prepare(sql) {
		return db.prepare(sql);
	},
	async batch(statements) {
		return statements.map((s) => ({ results: s.all() }));
	},
};
try {
	const source = await readLegacyMigrationSource(adapter),
		pre = await planLegacyCatalog(source);
	const groupByKey = Object.fromEntries(pre.issues.filter((i) => i.type === 'group_conflict').map((i) => [i.key, i.pickerGroup]));
	const disableRules = pre.issues.filter((i) => i.type === 'inactive_rule_target').map((i) => i.id);
	const known = new Set(pre.catalog.categories.flatMap((c) => c.legacyKeys));
	const planOnly = (source.planKeys ?? []).filter((key) => !known.has(key));
	const historicalKeys = [
		...new Set([
			...pre.reconciliation.unresolved.filter((r) => r.reason === 'unknown_legacy_key' && r.detailKey === r.rawKey).map((r) => r.rawKey),
			...planOnly,
		]),
	].map((key) => ({ key, group: 'Storico non categorizzato', kind: 'expense' }));
	console.log('Plan-only legacy identities', planOnly.length);
	// Confirm all historical labels are expense rows without reading private descriptions.
	for (const h of historicalKeys) assertExpense(h.key);
	function assertExpense(key) {
		if (db.prepare("SELECT COUNT(*) n FROM movements WHERE category=? AND (movement_type<>'Spesa' OR amount>=0)").get(key).n !== 0)
			throw Error('Historical role ambiguous');
	}
	const structuralByType = {};
	const structural = {
		Trasferimento: { name: 'Trasferimento', group: 'Trasferimenti', kind: 'transfer' },
		Investimento: { name: 'Investimenti', group: 'Investimenti', kind: 'other' },
		'Da verificare': { name: 'Da verificare', group: 'Da verificare', kind: 'other' },
		Entrata: { name: 'Altre entrate', group: 'Entrate', kind: 'income' },
	};
	for (const [type, value] of Object.entries(structural)) {
		if (source.rows.some((r) => r.type === type)) structuralByType[type] = value;
	}
	const decisions = { groupByKey, disableRules, historicalKeys, structuralByType };
	const plan = await planLegacyCatalog(source, decisions);
	const stats = {
		ready: plan.ready,
		groups: plan.catalog.groups.length,
		categories: plan.catalog.categories.length,
		coverage: plan.reconciliation.coverage,
		issues: plan.issues,
	};
	await writeFile(join(dirname(filepath), 'catalog-decisions-private.json'), JSON.stringify(decisions, null, 2));
	await writeFile(join(dirname(filepath), 'catalog-plan-private.json'), JSON.stringify(plan, null, 2));
	console.log(JSON.stringify(stats, null, 2));
	const budget = await readLegacyBudgetSource(adapter);
	const budgetRows = budget.rows
		.filter((r) => r.sheet === 'Budget')
		.map((r) => ({ row: r.row_number, label: JSON.parse(r.values_json)[0], kind: JSON.parse(r.values_json)[2] }))
		.filter((x) => x.kind === 'Vincolata');
	const utilityLabels = budget.meta.filter((r) => r.key === 'utility_estimates_v1').flatMap((r) => Object.keys(JSON.parse(r.value)));
	if (budget.meta.some((r) => r.key === 'condominium_estimates_v1')) utilityLabels.push('Condominio');
	console.log('Fixed labels', JSON.stringify(budgetRows));
	console.log('Utility keys', JSON.stringify(utilityLabels));
	const byName = new Map(plan.catalog.categories.map((c) => [c.name, c.id]));
	// Role names are explicit migration evidence from the frozen source, rather
	// than runtime rules based on labels. Preserve archived legacy categories.
	const roleLabels = {
		salary: ['Stipendio'],
		rent: ['Affitto'],
		utility: ['Elettricità', 'Gas', 'Acqua', 'Utenze', 'Condominio'],
		savings: ['Assicurazione', 'Bollo', 'Manutenzione auto', 'Dentista', 'Straordinarie'],
		fuel: ['Benzina'],
		refund: ['Rimborsi'],
	};
	const roles = Object.entries(roleLabels).flatMap(([role, labels]) =>
		labels.filter((label) => byName.has(label)).map((label) => ({ categoryId: byName.get(label), role })),
	);
	const budgetDecisions = { roles, confirmed: true };
	const bp = planBudgetMigration(budget, plan.catalog, budgetDecisions);
	await writeFile(join(dirname(filepath), 'budget-decisions-private.json'), JSON.stringify(budgetDecisions, null, 2));
	await writeFile(join(dirname(filepath), 'budget-plan-private.json'), JSON.stringify(bp, null, 2));
	console.log(
		'Budget plan',
		JSON.stringify({
			ready: bp.ready,
			issues: bp.issues,
			roles: bp.roles.length,
			fixed: bp.fixed.length,
			receipts: bp.receipts.length,
			slips: bp.slips.length,
			utility: bp.utility.length,
			rentSplits: bp.rentSplits.length,
		}),
	);
} catch (e) {
	console.error('Audit failed:', e.message);
	process.exitCode = 1;
} finally {
	db.close();
}
