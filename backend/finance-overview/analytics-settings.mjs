import { cents, money } from './analytics-balances.mjs';
const italian = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const parse = (row) => {
	const a = JSON.parse(row.values_json);
	if (!Array.isArray(a)) throw Error('Finance overview incomplete');
	return a;
};
export function salaryHistory(config, today) {
	const rows = [];
	for (const raw of config.filter((r) => r.sheet === 'Cedolini')) {
		const r = parse(raw),
			match = String(r[0] ?? '')
				.trim()
				.toLowerCase()
				.match(/^([a-z]{3})\s+(\d{2}|\d{4})$/);
		if (!match || !italian.includes(match[1])) continue;
		const year = match[2].length === 2 ? 2000 + Number(match[2]) : Number(match[2]),
			month = year + '-' + String(italian.indexOf(match[1]) + 1).padStart(2, '0');
		if (month > today.slice(0, 7)) continue;
		const baseKnown = r[1] !== null && r[1] !== '' && r[1] !== undefined,
			extraKnown = r[5] !== null && r[5] !== '' && r[5] !== undefined;
		if (!baseKnown && !extraKnown) continue;
		const base = baseKnown ? cents(Number(r[1])) : 0,
			additional = extraKnown ? cents(Number(r[5])) : 0;
		rows.push({
			month,
			base: money(base),
			additional: money(additional),
			gross: money(base + additional),
			...(!baseKnown ? { partial: true } : {}),
		});
	}
	if (new Set(rows.map((r) => r.month)).size !== rows.length) throw Error('Finance overview incomplete: duplicate payslip month');
	return rows.sort((a, b) => a.month.localeCompare(b.month));
}
export function planningConfig(config, today, balance) {
	const value = (sheet, row, col) => {
		const record = config.find((r) => r.sheet === sheet && r.row_number === row);
		const x = record ? parse(record)[col] : null;
		return x === null || x === '' || x === undefined ? null : Number(x);
	};
	const goal = value('Budget', 13, 14),
		saving = value('Budget', 14, 14),
		target = value('LifeOS Settings', 1, 0),
		monthsRemaining = 12 - Number(today.slice(5, 7));
	return {
		year: Number(today.slice(0, 4)),
		goal: Number.isFinite(goal) ? goal : null,
		monthlySaving: Number.isFinite(saving) ? Math.max(0, saving) : null,
		monthsRemaining,
		now: balance,
		projection: Number.isFinite(saving) ? money(cents(balance) + Math.max(0, cents(saving)) * monthsRemaining) : null,
		...(Number.isFinite(target) && target > 0 ? { savingsTarget: target } : {}),
	};
}
