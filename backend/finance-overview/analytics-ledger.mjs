import { money, monthBefore } from './analytics-balances.mjs';
import { salaryByReceipt } from '../finance-budget/domain/salary.mjs';
const add = (m, key, value) => {
	const sum = (m.get(key) ?? 0) + value;
	if (!Number.isSafeInteger(sum)) throw Error('Finance overview incomplete');
	m.set(key, sum);
};
function transferPairs(rows) {
	const groups = new Map();
	const key = (r) => (r.transferId ? 'id:' + r.transferId : 'candidate:' + r.date + ':' + Math.abs(r.amountCents));
	for (const r of rows)
		if (r.type === 'Trasferimento') {
			const k = key(r),
				old = groups.get(k) ?? [];
			// Three or more candidates are ambiguous; never select a match arbitrarily.
			if (old.length < 3) old.push(r);
			groups.set(k, old);
		}
	const paired = new Set();
	for (const group of groups.values())
		if (group.length === 2) {
			const [a, b] = group;
			if (a.account !== b.account && a.amountCents !== 0 && a.amountCents === -b.amountCents) {
				paired.add(a.row);
				paired.add(b.row);
			}
		}
	return paired;
}
export function observedLedger(data, today) {
	const rows = data.movements.filter(
		(r) => r.date <= today && r.status === 'Eseguito' && ['Trade Republic', 'Revolut'].includes(r.account),
	);
	const labels = new Map(data.catalog.categories.map((c) => [c.id, c.name])),
		paired = transferPairs(rows);
	const grouped = new Map(),
		expenses = new Map(),
		incomeSources = new Map(),
		expenseAudit = [],
		incomeAudit = [],
		unresolvedTransfers = [];
	const month = (key) => {
		if (!grouped.has(key))
			grouped.set(key, { month: key, income: 0, spent: 0, reconciledIncome: 0, hasRecords: false, categories: new Map() });
		return grouped.get(key);
	};
	for (const r of rows) {
		const key = r.date.slice(0, 7),
			m = month(key),
			name = labels.get(r.categoryId);
		if (r.type === 'Entrata' && r.amountCents > 0) {
			const source = data.roles.salary.has(r.categoryId)
				? 'Stipendio'
				: data.roles.refund.has(r.categoryId)
					? 'Rimborsi'
					: (name ?? 'Da classificare');
			m.income += r.amountCents;
			m.hasRecords = true;
			add(incomeSources, source, r.amountCents);
			incomeAudit.push({ date: r.date, name: r.description, amount: money(r.amountCents), source, categoryId: r.categoryId });
		} else if (r.type === 'Spesa' && r.amountCents < 0) {
			const key = r.categoryId ?? 'unresolved:';
			m.spent -= r.amountCents;
			m.hasRecords = true;
			add(m.categories, key, -r.amountCents);
			add(expenses, key, -r.amountCents);
			expenseAudit.push({
				row: r.row,
				date: r.date,
				name: r.description,
				amount: money(-r.amountCents),
				category: name ?? 'Da classificare',
				categoryId: r.categoryId,
				account: r.account,
				estimated: false,
			});
		} else if (r.type === 'Trasferimento') {
			if (!paired.has(r.row)) unresolvedTransfers.push({ row: r.row, date: r.date, amount: money(r.amountCents), account: r.account });
		}
	}
	// Reconciliation is sourced from the same verified receipt calculation as
	// budget, not from assumed earnings or duplicated payslips.
	for (const year of new Set([...grouped.keys(), ...data.receipts.map((r) => r.month)].map((m) => m.slice(0, 4)))) {
		const result = salaryByReceipt({
			movements: data.movements,
			receipts: data.receipts,
			slips: data.slips,
			month: year + '-12',
			todayDay: today,
			salaryIds: data.roles.salary,
		});
		for (const [key, value] of Object.entries(result.reconciledIncome))
			if (key.startsWith(year) && key <= today.slice(0, 7) && value > 0) {
				const m = month(key);
				m.reconciledIncome = value;
				m.hasRecords = true;
				add(incomeSources, 'Stipendio', value);
			}
	}
	const categoriesFor = (map) =>
		[...map]
			.map(([id, value]) => ({
				name: labels.get(id) ?? 'Da classificare',
				amount: money(value),
				categoryId: id === 'unresolved:' ? null : id,
			}))
			.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
	const projection = (m) => ({
		month: m.month,
		income: money(m.income),
		spent: money(m.spent),
		reconciledIncome: money(m.reconciledIncome),
		hasRecords: m.hasRecords,
	});
	return { grouped, projection, categoriesFor, expenses, incomeSources, expenseAudit, incomeAudit, unresolvedTransfers, rows };
}
export function forecastHistory(data, today) {
	const paid = new Map();
	for (const l of data.links) if (l.role === 'payment') add(paid, Number(l.movement_source_row), l.attributed_cents);
	for (const p of Object.values(data.planState.payments ?? {}))
		if (p.status === 'posted' && p.movementId) add(paid, p.movementId, p.amountCents);
	return Array.from({ length: 6 }, (_, i) => {
		const month = monthBefore(today.slice(0, 7), 6 - i);
		const rows = data.movements.filter(
			(r) => r.account === 'Trade Republic' && r.status === 'Eseguito' && r.date.slice(0, 7) === month && r.date < today,
		);
		const net = rows.reduce((n, r) => n + r.amountCents, 0),
			extra = rows.reduce((n, r) => n + (r.amountCents < 0 ? Math.min(-r.amountCents, paid.get(r.row) ?? 0) : 0), 0);
		return { month, observed: rows.length > 0, ordinaryNet: money(net + extra), extraPaid: money(extra) };
	});
}
