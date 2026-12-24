import { civilDay } from '../../common/civil-date.mjs';
const rolesAllowed = ['salary', 'rent', 'utility', 'savings', 'fuel', 'refund'];
const cents = (value, { allowEmpty = false } = {}) => {
	if (allowEmpty && (value == null || value === '')) return 0;
	if ((typeof value !== 'number' && typeof value !== 'string') || value === '' || !Number.isFinite(Number(value)) || Number(value) < 0)
		throw Error('Invalid legacy money');
	const result = Math.round(Number(value) * 100);
	if (!Number.isSafeInteger(result)) throw Error('Invalid legacy money');
	return result;
};
// A dry-run source_rows adapter. The caller supplies reviewed stable-role choices,
// never derives income/savings/utility semantics from mutable labels at runtime.
export function planBudgetMigration(source, catalog, decisions = {}) {
	const issues = [],
		ids = new Set(catalog.categories.map((c) => c.id)),
		byLabel = new Map();
	function add(label, id) {
		if (byLabel.has(label) && byLabel.get(label) !== id) throw Error('Ambiguous historical budget category');
		byLabel.set(label, id);
	}
	for (const c of catalog.categories) {
		add(c.name, c.id);
		for (const label of c.legacyKeys ?? []) add(label, c.id);
	}
	const roles = decisions.roles ?? [],
		roleKeys = new Set();
	for (const r of roles) {
		if (!ids.has(r.categoryId) || !rolesAllowed.includes(r.role)) throw Error('Invalid role decision');
		const key = r.categoryId + '\u001f' + r.role;
		if (roleKeys.has(key)) throw Error('Duplicate role decision');
		roleKeys.add(key);
	}
	const has = (id, role) => roles.some((r) => r.categoryId === id && r.role === role),
		rent = roles.filter((r) => r.role === 'rent');
	if (!roles.some((r) => r.role === 'salary')) issues.push({ type: 'missing_salary_role' });
	if (rent.length !== 1) issues.push({ type: 'missing_or_ambiguous_rent_role' });
	const bySheet = new Map();
	for (const row of source.rows) {
		const rows = bySheet.get(row.sheet) ?? new Map();
		if (rows.has(row.row_number)) throw Error('Duplicate legacy sheet row');
		const values = JSON.parse(row.values_json);
		if (!Array.isArray(values)) throw Error('Invalid legacy sheet row');
		rows.set(row.row_number, values);
		bySheet.set(row.sheet, rows);
	}
	const budget = bySheet.get('Budget') ?? new Map(),
		fixed = new Map();
	if (rent.length === 1) {
		const cell = budget.get(3)?.[14];
		if (cell === undefined) issues.push({ type: 'rent_source_missing' });
		else fixed.set(rent[0].categoryId, cents(cell));
	}
	for (let i = 2; i <= 7; i++) {
		const r = budget.get(i);
		if (!r || r[2] !== 'Vincolata') continue;
		const categoryId = byLabel.get(String(r[0]));
		if (!categoryId) {
			issues.push({ type: 'unknown_fixed_category', label: r[0] });
			continue;
		}
		fixed.set(categoryId, cents(r[1], { allowEmpty: true }));
	}
	const receipts = [];
	for (const [row, r] of [...(bySheet.get('Riconciliazione stipendi') ?? new Map())].sort(([a], [b]) => a - b)) {
		if (row < 2 || !r[0]) continue;
		const day = String(r[0]).slice(0, 10);
		try {
			civilDay(day);
		} catch {
			issues.push({ type: 'invalid_payroll_date', row });
			continue;
		}
		const amountCents = cents(r[2], { allowEmpty: true });
		if (amountCents > 0)
			receipts.push({
				id: `legacy-payroll-${row}`,
				month: day.slice(0, 7),
				competence: String(r[1] ?? ''),
				amountCents,
				status: String(r[5] ?? ''),
				source: String(r[6] ?? ''),
			});
	}
	const slips = [],
		seen = new Set();
	for (const [row, r] of bySheet.get('Cedolini') ?? []) {
		if (!r[0] || r[5] == null || r[5] === '' || (row === 1 && !Number.isFinite(Number(r[5])))) continue;
		const amountCents = cents(r[5], { allowEmpty: true });
		const competence = String(r[0]),
			key = competence + '\u001f' + amountCents;
		if (amountCents > 0 && !seen.has(key)) {
			seen.add(key);
			slips.push({ competence, additionalCents: amountCents });
		}
	}
	const meta = new Map(source.meta.map((r) => [r.key, JSON.parse(r.value)])),
		utility = [];
	const configs = Object.entries(meta.get('utility_estimates_v1') ?? {}).map(([label, config]) => ({ label, config, manualOnly: false }));
	if (meta.has('condominium_estimates_v1'))
		configs.push({ label: 'Condominio', config: meta.get('condominium_estimates_v1'), manualOnly: true });
	for (const { label, config, manualOnly } of configs) {
		const categoryId = byLabel.get(label);
		if (!categoryId || !has(categoryId, 'utility')) {
			issues.push({ type: 'unknown_utility_role', label });
			continue;
		}
		const baseCents = config.base === undefined ? (fixed.get(categoryId) ?? 0) : cents(config.base),
			changes = (config.changes ?? []).map((c) => {
				if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(c.month)) throw Error('Invalid utility month');
				return { month: c.month, cents: cents(c.value) };
			});
		if (!fixed.has(categoryId)) fixed.set(categoryId, baseCents);
		utility.push({ categoryId, baseCents, changes, manualOnly });
	}
	const rentSplits = [];
	const split = meta.get('rent_condominium_split_v1158');
	if (split && rent.length === 1) {
		if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(split.fromMonth)) throw Error('Invalid rent split month');
		rentSplits.push({
			categoryId: rent[0].categoryId,
			fromMonth: split.fromMonth,
			sourceCents: cents(split.sourceAmount),
			rentCents: cents(split.rent),
		});
	}
	return {
		ready: decisions.confirmed === true && issues.length === 0,
		issues,
		roles,
		fixed: [...fixed].map(([categoryId, estimateCents]) => ({ categoryId, estimateCents })),
		receipts,
		slips,
		utility,
		rentSplits,
		privateRules: decisions.privateRules ?? {},
		confirmed: decisions.confirmed === true,
		catalogRevision: catalog.revision,
	};
}
