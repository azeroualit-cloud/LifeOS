import { civilDay, romeDay } from '../common/civil-date.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { getBudget } from '../finance-budget/application/get-budget.mjs';
const accounts = ['Trade Republic', 'Revolut'];
const anchors = `WITH ranked AS (SELECT id,account,as_of_day,amount_cents,event_watermark,ROW_NUMBER() OVER(PARTITION BY account ORDER BY as_of_day DESC,id DESC) rn FROM account_balance_snapshots WHERE account IN ('Trade Republic','Revolut') AND as_of_day<=?) SELECT s.account,s.id,s.as_of_day,s.amount_cents,s.event_watermark,COALESCE(SUM(e.delta_cents),0) delta FROM ranked s LEFT JOIN account_balance_events e ON e.account=s.account AND e.id>s.event_watermark AND e.day<=? AND NOT(e.absorbed_snapshot_id IS NOT NULL AND e.absorbed_snapshot_id<=s.id) WHERE s.rn=1 GROUP BY s.account,s.id,s.as_of_day,s.amount_cents,s.event_watermark`;
const cashflow = `SELECT COUNT(*) n,COALESCE(SUM(CASE WHEN movement_type='Entrata' AND amount>0 THEN CAST(ROUND(amount*100) AS INTEGER) ELSE 0 END),0) income,COALESCE(SUM(CASE WHEN movement_type='Spesa' AND amount<0 THEN -CAST(ROUND(amount*100) AS INTEGER) ELSE 0 END),0) expenses,COALESCE(SUM(CASE WHEN movement_type='Spesa' AND amount>0 THEN CAST(ROUND(amount*100) AS INTEGER) ELSE 0 END),0) refunds,COALESCE(SUM(CASE WHEN typeof(amount) NOT IN ('integer','real') THEN 1 ELSE 0 END),0) invalid FROM movements WHERE account IN ('Trade Republic','Revolut') AND status='Eseguito' AND actual_date>=? AND actual_date<=?`;
export async function readOverview(db, principal, scope, rawDay, today = romeDay()) {
	const day = civilDay(rawDay);
	if (day > today) throw Error('Invalid date');
	const [owners, snapshots, flows] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(anchors).bind(day, day),
		db.prepare(cashflow).bind(day.slice(0, 7) + '-01', day),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const balances = accounts.map((account) => {
		const s = snapshots.results.find((x) => x.account === account),
			cents =
				s && Number.isSafeInteger(s.amount_cents) && Number.isSafeInteger(s.delta) && Number.isSafeInteger(s.amount_cents + s.delta)
					? s.amount_cents + s.delta
					: null;
		return { account, cents, anchorDay: s?.as_of_day ?? null };
	});
	const complete = balances.every((x) => x.cents !== null),
		f = flows.results[0],
		flowComplete = f.invalid === 0 && [f.income, f.expenses, f.refunds].every(Number.isSafeInteger);
	let budget = null;
	try {
		const b = await getBudget(db, principal, day.slice(0, 7), scope, today);
		if (b) budget = { remainingCents: b.remainingCents, complete: b.complete };
	} catch {}
	return {
		day,
		balances,
		totalCents: complete ? balances.reduce((n, x) => n + x.cents, 0) : null,
		budget,
		cashflow: flowComplete
			? { incomeCents: f.income, expenseCents: f.expenses, refundCents: f.refunds, netCents: f.income - f.expenses + f.refunds, count: f.n }
			: null,
	};
}
