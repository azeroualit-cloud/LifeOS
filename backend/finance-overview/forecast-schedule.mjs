import { civilDay } from '../common/civil-date.mjs';
import { cycleKey } from '../finance-plans/domain/payment.mjs';
import { isUtilityPlan } from '../finance-budget/domain/plans.mjs';
const validDay = (value) => {
	try {
		return civilDay(value);
	} catch {
		return null;
	}
};
const month = (value) =>
	typeof value === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(value) ? value : (validDay(value)?.slice(0, 7) ?? null);
const idx = (value) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1;
const at = (index) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
const add = (value, n) => at(idx(value) + n);
const safe = (value) => Number.isSafeInteger(value) && value >= 0;
const ignored = new Set(['Pagato', 'Annullato', 'Previsto']);
// Cash due, not monthly reserve allocations. A past or current unpaid due date
// is carried into the first future scenario period, with the original due month.
export function forecastSchedule(data, today, horizon) {
	const current = today.slice(0, 7),
		first = add(current, 1),
		last = add(current, horizon);
	const payments = [],
		issues = [];
	const plans = Object.values(data.planState.plans ?? {}),
		posted = Object.values(data.planState.payments ?? {});
	const actual = posted.filter((p) => p.status === 'posted' && p.date <= today);
	if (posted.some((p) => !['posted', 'deleted'].includes(p.status))) issues.push('pending-payment');
	if (posted.some((p) => p.status === 'posted' && (!safe(p.amountCents) || !validDay(p.date) || p.date > today)))
		issues.push('invalid-posted-payment');
	const emit = (key, name, due, total, paid) => {
		if (!due || !safe(total) || !safe(paid)) {
			issues.push('invalid-due:' + key);
			return;
		}
		if (due > last || total <= paid) return;
		payments.push({ key, name, month: due < first ? first : due, dueMonth: due, cents: total - paid });
	};
	const adopted = (row, due) =>
		plans.some((p) => p.legacy?.type === 'extra' && Number(p.legacy.sourceRow) === Number(row) && due && due >= p.legacy.fromMonth);
	const extras = new Map(data.overview.extras.map((x) => [x.source_row, x]));
	const cycles = data.overview.cycles;
	const seenLinks = new Map();
	for (const link of data.overview.links.filter((l) => l.role === 'payment' && l.account === 'Trade Republic')) {
		const cap = typeof link.amount === 'number' ? Math.round(-link.amount * 100) : null;
		const old = seenLinks.get(link.movement_source_row) ?? { cap, attributed: 0 };
		old.attributed += link.attributed_cents;
		if (!safe(cap) || old.cap !== cap || !safe(old.attributed) || old.attributed > cap) issues.push('over-attributed-legacy-payment');
		seenLinks.set(link.movement_source_row, old);
	}

	for (const c of cycles) {
		const e = extras.get(c.extraordinary_source_row),
			due = month(c.end_month);
		if (c.kind !== 'expense' || ignored.has(c.status) || adopted(c.extraordinary_source_row, due)) continue;
		if (!e) {
			issues.push('missing-extra:' + c.id);
			continue;
		}
		if (e.payment_account && e.payment_account !== 'Trade Republic') continue;
		const links = data.overview.links.filter((l) => l.cycle_id === c.id && l.role === 'payment');
		if (
			links.some(
				(l) =>
					!safe(l.attributed_cents) || !validDay(l.actual_date) || l.actual_date > today || (l.account && l.account !== 'Trade Republic'),
			)
		) {
			issues.push('invalid-legacy-link:' + c.id);
			continue;
		}
		emit(
			'legacy:' + c.id,
			e.name,
			due,
			c.total_cents,
			links.reduce((n, l) => n + l.attributed_cents, 0),
		);
	}
	// Historical annual schedule may not have been materialized yet. Project only
	// the explicit recurrence/known original amount; other missing cycles are unknown.
	for (const e of extras.values()) {
		if (
			(ignored.has(e.status) && e.repeat_rule !== 'Annuale') ||
			e.status === 'Annullato' ||
			(e.payment_account && e.payment_account !== 'Trade Republic')
		)
			continue;
		const rows = cycles.filter((c) => c.extraordinary_source_row === e.source_row);
		if (e.repeat_rule !== 'Annuale') {
			if (!rows.length && !adopted(e.source_row, month(e.end_month))) issues.push('missing-cycle:' + e.source_row);
			continue;
		}
		const start = month(e.start_month),
			end = month(e.end_month);
		if (!start || !end || idx(end) < idx(start) || idx(end) - idx(start) >= 12 || !Number.isFinite(e.total)) {
			issues.push('invalid-annual:' + e.source_row);
			continue;
		}
		for (let y = Math.max(0, Math.floor((idx(current) - idx(end)) / 12)); idx(add(start, 12 * y)) <= idx(last); y++) {
			const due = add(end, y * 12),
				cycleStart = add(start, y * 12);
			if (due < current || adopted(e.source_row, due) || rows.some((c) => month(c.start_month) === cycleStart)) continue;
			if (y === 0 && ignored.has(e.status)) continue;
			emit(`annual:${e.source_row}:${cycleStart}`, e.name, due, Math.round(e.total * 100), 0);
		}
	}
	for (const p of plans) {
		if (p.status === 'pendingPayment') {
			issues.push('pending-plan:' + p.id);
			continue;
		}
		if (p.status !== 'active' || isUtilityPlan(p, data.roles.utility)) continue;
		const settled = actual.filter((x) => x.planId === p.id);
		if (p.kind === 'goal')
			emit(
				'goal:' + p.id,
				p.name,
				month(p.endMonth),
				p.amountCents,
				settled.reduce((n, x) => n + x.amountCents, 0),
			);
		if (p.kind !== 'fixed' || p.intervalMonths === 1) continue;
		if (
			!Number.isInteger(p.intervalMonths) ||
			p.intervalMonths < 2 ||
			p.intervalMonths > 12 ||
			!month(p.startMonth) ||
			!month(p.intervalAnchor ?? p.startMonth)
		) {
			issues.push('invalid-fixed:' + p.id);
			continue;
		}
		for (let offset = 0; offset <= horizon; offset++) {
			const m = add(current, offset);
			if (m < p.startMonth || [p.endMonth, p.stopAfter, p.closedMonth].some((end) => end && m > end)) continue;
			const cycle = cycleKey(p, m);
			if (add(cycle, p.intervalMonths - 1) !== m) continue;
			let amount = p.amountCents;
			for (const rate of [...(p.rateChanges ?? [])].sort((a, b) => a.fromMonth.localeCompare(b.fromMonth)))
				if (rate.fromMonth <= m) amount = rate.amountCents;
			emit(
				`fixed:${p.id}:${cycle}`,
				p.name,
				m,
				amount,
				settled.filter((x) => x.settlementKey === cycle).reduce((n, x) => n + x.amountCents, 0),
			);
		}
	}
	payments.sort(
		(a, b) =>
			a.month.localeCompare(b.month) ||
			Number(!a.key.startsWith('legacy:')) - Number(!b.key.startsWith('legacy:')) ||
			a.key.localeCompare(b.key),
	);
	return { complete: issues.length === 0, issues, payments };
}
