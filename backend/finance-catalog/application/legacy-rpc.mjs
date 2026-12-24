import { suggestCategory } from './suggest.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { readPeriodReport } from '../infrastructure/period-report.mjs';
import { legacyPicker } from './legacy-picker.mjs';
// Injectable compatibility adapter for the IPA112 RPC boundary. Not yet wired
// into a deployed Worker. The principal and ledger scope come from trusted auth.
export async function handleLegacyFinanceRpc({ db, principal, method, args = [], ledgerScope }) {
	if (method === 'getFinanceCategorySuggestion') return { handled: true, data: await suggestCategory(db, principal, ledgerScope, args[0]) };
	const categorySettings = ['getSettings', 'saveSettings'].includes(method) && args[0] === 'finance-categories';
	if (!categorySettings && !['getFinanceCategoryOptions', 'getFinanceCategoryPeriod'].includes(method)) return { handled: false };
	if (typeof principal !== 'string' || !principal.trim()) throw Error('Unauthorized');
	if (method === 'getFinanceCategoryPeriod') {
		const report = await readPeriodReport(db, principal, args[0], args[1], ledgerScope);
		if (args[2] === 2) return { handled: true, data: report };
		if (!report.complete) throw Error('Incomplete category report; reconcile before returning legacy totals');
		return {
			handled: true,
			data: {
				version: 1,
				months: report.months.map((m) => ({
					month: m.month,
					categories: m.categories.map((c) => ({ name: c.name, amount: c.cents / 100 })),
				})),
			},
		};
	}
	const cat = await readCatalog(db, principal);
	if (!cat) throw Error('Catalog not initialized');
	const doc = legacyPicker(cat);
	if (method === 'getFinanceCategoryOptions') return { handled: true, data: [...doc.groups.flatMap((g) => g.items), ...doc.income] };
	const data = {
		key: 'finance-categories',
		doc: { ...doc, catalogVersion: 2, catalogRevision: cat.revision, catalogGroups: cat.groups, categories: cat.categories },
		modified: cat.revision,
		financeCategoryRevision: 1,
	};
	// The installed native client reads this document and does not edit it. A
	// stale web-admin document cannot overwrite the canonical catalog. Explicit
	// v2 commands are required for writes; no silent conversion of label edits.
	if (method === 'saveSettings')
		return { handled: true, data: { ...data, saved: false, ...(args[3] === undefined ? {} : { checkedModified: args[3] }) } };
	return { handled: true, data };
}
