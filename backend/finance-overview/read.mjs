import { financePosition } from './position.mjs';
import { civilDay, romeDay } from '../common/civil-date.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { getBudget } from '../finance-budget/application/get-budget.mjs';
import { anchors, projectBalances } from './balances.mjs';
const cashflow = `SELECT COUNT(*) n,COALESCE(SUM(CASE WHEN movement_type='Entrata' AND amount>0 THEN CAST(ROUND(amount*100) AS INTEGER) ELSE 0 END),0) income,COALESCE(SUM(CASE WHEN movement_type='Spesa' AND amount<0 THEN -CAST(ROUND(amount*100) AS INTEGER) ELSE 0 END),0) expenses,COALESCE(SUM(CASE WHEN movement_type='Spesa' AND amount>0 THEN CAST(ROUND(amount*100) AS INTEGER) ELSE 0 END),0) refunds,COALESCE(SUM(CASE WHEN typeof(amount) NOT IN ('integer','real') THEN 1 ELSE 0 END),0) invalid FROM movements WHERE account IN ('Trade Republic','Revolut') AND status='Eseguito' AND actual_date>=? AND substr(actual_date,1,10)<=?`;
export async function readOverview(db, principal, scope, rawDay, today = romeDay()) {
	const day = civilDay(rawDay);
	if (day > today) throw Error('Invalid date');
	const [owners, snapshots, flows] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(anchors).bind(day, day),
		db.prepare(cashflow).bind(day.slice(0, 7) + '-01', day),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	let balances = projectBalances(snapshots.results);
	const f = flows.results[0],
		flowComplete = f.invalid === 0 && [f.income, f.expenses, f.refunds].every(Number.isSafeInteger);
	let budget = null,
		position = null;
	try {
		const current = day === today ? await financePosition(db, principal, scope, day.slice(0, 7), today) : null;
		if (current) {
			balances = current.balances;
			position = {
				tradeRepublicCents: current.tr?.cents ?? null,
				committedCents: current.reserve?.committedCents ?? null,
				freeCents: current.free,
			};
		}
		const b = current?.selected ?? (await getBudget(db, principal, day.slice(0, 7), scope, today));
		if (b) budget = { remainingCents: b.remainingCents, complete: b.complete };
	} catch {}
	const complete = balances.every((x) => x.cents !== null);
	return {
		day,
		balances,
		totalCents: complete ? balances.reduce((n, x) => n + x.cents, 0) : null,
		budget,
		position,
		cashflow: flowComplete
			? { incomeCents: f.income, expenseCents: f.expenses, refundCents: f.refunds, netCents: f.income - f.expenses + f.refunds, count: f.n }
			: null,
	};
}
