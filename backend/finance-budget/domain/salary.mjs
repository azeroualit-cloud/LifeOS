import { previousMonth } from '../../finance-catalog/domain/trends.mjs';
// Port of salaryByReceipt in the frozen 23/12 Worker. Bank credits are actual
// observations; only documented reconciliations fill missing payment parts.
export function salaryByReceipt({ movements, receipts, slips, month, todayDay, salaryIds }) {
	const today = todayDay.slice(0, 7),
		cutoff = today < month ? today : month,
		months = Array.from({ length: 12 }, (_, i) => previousMonth(cutoff, 11 - i));
	const credits = new Map(
		[...months, ...receipts.filter((p) => p.status === 'Ricostruito' && p.month <= today).map((p) => p.month)].map((m) => [
			m,
			{ bank: [], parts: new Map() },
		]),
	);
	const seen = new Set();
	for (const row of movements) {
		if (
			row.account !== 'Trade Republic' ||
			row.status !== 'Eseguito' ||
			row.type === 'Trasferimento' ||
			!Number.isSafeInteger(row.amountCents) ||
			row.amountCents <= 0
		)
			continue;
		const bucket = credits.get(row.date.slice(0, 7));
		if (!bucket || row.date > todayDay || !salaryIds.has(row.categoryId) || seen.has(row.row)) continue;
		seen.add(row.row);
		bucket.bank.push(row.amountCents);
	}
	for (const item of receipts) {
		if (
			!credits.has(item.month) ||
			!['Ricostruito', 'Verificato'].includes(item.status) ||
			!Number.isSafeInteger(item.amountCents) ||
			item.amountCents <= 0
		)
			continue;
		const extra = item.source === 'Cedolino aggiuntivo';
		if (extra && !slips.some((s) => s.competence === item.competence && s.additionalCents === item.amountCents)) continue;
		const key = JSON.stringify([item.competence, extra, item.amountCents]),
			parts = credits.get(item.month).parts;
		if (item.status === 'Verificato' || !parts.has(key))
			parts.set(key, { cents: item.amountCents, extra, verified: item.status === 'Verificato' });
	}
	const missing = [],
		present = [],
		extras = [],
		reconciledIncome = {};
	let total = 0;
	for (const key of credits.keys()) {
		const { bank, parts: records } = credits.get(key),
			parts = [...records.values()],
			paid = bank.reduce((s, n) => s + n, 0),
			documented = parts.reduce((s, p) => s + p.cents, 0);
		let net = paid;
		if (paid !== documented && !bank.includes(documented))
			for (const part of parts) {
				const i = bank.indexOf(part.cents);
				if (i >= 0) bank.splice(i, 1);
				else if (!part.verified) net += part.cents;
			}
		if (net > paid) reconciledIncome[key] = net - paid;
		if (!months.includes(key)) continue;
		if (!net) {
			missing.push(key);
			continue;
		}
		total += net;
		if (!Number.isSafeInteger(total)) throw Error('Unsafe salary sum');
		present.push(key);
		const extra = parts.filter((p) => p.extra && !p.verified).reduce((s, p) => s + p.cents, 0);
		if (extra) extras.push({ month: key, amountCents: extra });
	}
	return {
		known: present.length > 0,
		averageCents: present.length ? Math.round(total / present.length) : 0,
		from: present[0] ?? null,
		to: present.at(-1) ?? null,
		months: present.length,
		requested: 12,
		missing,
		extras,
		reconciledIncome,
	};
}
