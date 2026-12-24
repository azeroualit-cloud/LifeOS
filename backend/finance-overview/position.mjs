import { readBudgetInputs } from '../finance-budget/infrastructure/read.mjs';
import { projectLegacyAllocations } from '../finance-budget/domain/legacy-allocations.mjs';
import { calculateBudget } from '../finance-budget/application/get-budget.mjs';
import { projectBalances } from './balances.mjs';
import { reservedCommitments } from './commitments.mjs';

export async function financePosition(db, principal, scope, month, today, analytics = false) {
	const data = await readBudgetInputs(db, principal, month, scope, today, analytics);
	if (!data) return null;
	const currentMonth = today.slice(0, 7);
	const curData = {
		...data,
		allocations: projectLegacyAllocations(
			currentMonth,
			data.overview.extras,
			data.overview.cycles,
			data.overview.allocations.filter((a) => a.month === currentMonth),
		),
	};
	const selected = calculateBudget(data, month, today, (analytics = false)),
		current = calculateBudget(curData, currentMonth, today);
	const balances = projectBalances(data.overview.balances),
		tr = balances.find((x) => x.account === 'Trade Republic'),
		revolut = balances.find((x) => x.account === 'Revolut');
	const reserve = current.complete ? reservedCommitments(curData, current) : null;
	const free = reserve && tr?.cents != null ? tr.cents - reserve.committedCents : null;
	if (free !== null && !Number.isSafeInteger(free)) throw Error('Finance overview incomplete');
	return { data, current, selected, balances, tr, revolut, reserve, free };
}
