import { mergeAnalytics } from './analytics.mjs';
import { financePosition } from './position.mjs';
import { projectLegacyAllocations } from '../finance-budget/domain/legacy-allocations.mjs';
import { storedCivilDay, romeDay } from '../common/civil-date.mjs';
import { links } from '../finance-routing/existing.mjs';
import { canonicalPlanState } from '../finance-budget/application/legacy-plan-adapter.mjs';

const euros = (cents) => {
	if (!Number.isSafeInteger(cents)) throw Error('Finance overview incomplete');
	return cents / 100;
};
const name = (catalog, id) => catalog.categories.find((c) => c.id === id)?.name;
function budgetBreakdown(data, budget) {
	return budget.breakdown.map((b) => ({
		name:
			b.name ??
			name(data.catalog, b.categoryId) ??
			{ extra: 'Accantonamenti e straordinarie', advance: 'Anticipi', recovery: 'Recuperi' }[b.kind] ??
			b.kind,
		amount: euros(b.cents),
		...(b.planId ? { planId: b.planId } : {}),
	}));
}
function legacyTransactions(data, month) {
	return data.rawMovements
		.filter((r) => r.status === 'Eseguito' && r.actual_date?.slice(0, 7) === month)
		.map((r) => {
			const day = storedCivilDay(r.actual_date),
				desc = r.description;
			if (typeof desc !== 'string' || !desc.trim() || !Number.isSafeInteger(r.source_row) || r.source_row < 1)
				throw Error('Finance overview incomplete');
			const label = name(data.catalog, r.category_id),
				historical = r.category ?? '',
				category = label ?? historical;
			const { payment, bill } = links(data.planState, r.source_row);
			const period = bill?.utilityPeriod ?? payment?.utilityPeriod;
			return {
				row: r.source_row,
				date: day,
				name: desc,
				amount: euros(r.cents),
				account: r.account,
				category,
				displayCategory: category,
				historicalCategory: historical,
				categoryId: r.category_id ?? null,
				unresolvedCategory: !label,
				type: r.movement_type,
				status: r.status,
				counterpart: r.counterparty_account ?? '',
				financePlanId: payment?.planId ?? '',
				financePlanPaymentId: payment?.id ?? '',
				financePlanCompetenceMonths: payment?.competenceMonths ?? r.competence_months ?? 1,
				budgetTreatment: r.treatment,
				...(period ? { utilityCompetenceStartMonth: period.start, utilityCompetenceEndMonth: period.end } : {}),
			};
		})
		.sort((a, b) => b.date.localeCompare(a.date) || b.row - a.row);
}
function nativeAllocations(data, month, todayMonth) {
	const { allocations, extras, cycles } = data.overview;
	const years = [...new Set([month.slice(0, 4), todayMonth.slice(0, 4)])],
		all = [];
	const state = canonicalPlanState(data.planState, data.catalog, data.aliases);
	const adopted = new Set(
		Object.values(state.plans ?? {})
			.filter((p) => p.legacy?.type === 'extra')
			.map((p) => Number(p.legacy.sourceRow)),
	);
	for (const y of years)
		for (let m = 1; m <= 12; m++) {
			const key = y + '-' + String(m).padStart(2, '0');
			const rows = projectLegacyAllocations(
				key,
				extras,
				cycles,
				allocations.filter((a) => a.month === key),
			).filter((a) => !adopted.has(Number(a.extraordinary_source_row)));
			// Old IPA actions require persisted cycle IDs. Do not silently fake one.
			if (rows.some((a) => a.projected || !Number.isSafeInteger(a.cycle_id)))
				throw Error('Finance overview incomplete: allocation migration required');
			all.push(...rows);
		}
	return all;
}
export async function legacyFinanceOverview(db, principal, scope, year, monthNumber, today = romeDay(), analytics = false) {
	if (!Number.isInteger(year) || year < 2024 || year > 2035 || !Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12)
		throw Error('Invalid period');
	const month = year + '-' + String(monthNumber).padStart(2, '0'),
		currentMonth = today.slice(0, 7);
	const position = await financePosition(db, principal, scope, month, today, analytics);
	if (!position) throw Error('Finance overview incomplete');
	return projectLegacyOverview(position, year, monthNumber, today, month, currentMonth, analytics);
}
function projectLegacyOverview(position, year, monthNumber, today, month, currentMonth, analytics) {
	const { data, selected, current, tr, revolut, reserve, free } = position;
	// IPA112 historically used zero salary before the first observed receipt.
	// Keep its historical rows accessible, without changing the v2 unknown value.
	const legacyUnobservedSalary =
		month < currentMonth &&
		!selected.salaryWindow.known &&
		selected.unknownCount === 0 &&
		selected.coverage.profileVerified &&
		!selected.coverage.unknownIncome;
	if (
		(!selected.complete && !legacyUnobservedSalary) ||
		!current.complete ||
		tr?.cents == null ||
		revolut?.cents == null ||
		!reserve ||
		free === null
	)
		throw Error('Finance overview incomplete');
	const commitments = reserve.items.map(({ estimateCents, paidCents, remainingCents, ...item }) => ({
		...item,
		estimate: euros(estimateCents),
		...(paidCents === undefined ? {} : { paid: euros(paidCents) }),
		remaining: euros(remainingCents),
	}));
	const committedCents = reserve.committedCents,
		budget = euros(tr.cents),
		remainingFree = euros(free);
	const nativePlans = {
		...selected.planView,
		plans: selected.planView.plans.map((p) => ({ ...p, category: name(data.catalog, p.categoryId) ?? p.category ?? '' })),
	};
	const result = {
		year,
		month: monthNumber,
		key: month,
		today,
		appVersion: 'lifeos-rework-stage',
		reports110: true,
		summary: {
			monthlySalary: euros(legacyUnobservedSalary ? 0 : selected.salaryCents),
			salaryObservationAvailable: !legacyUnobservedSalary,
			monthlyCommitted: euros(selected.committedCents),
			monthlySpent: euros(selected.spentCents),
			monthlyRemaining: euros(legacyUnobservedSalary ? -selected.committedCents - selected.spentCents : selected.remainingCents),
			monthlyBudgetBreakdown: budgetBreakdown(data, selected),
			salaryAllocation: selected.salaryAllocation,
			budget,
			committedCurrent: euros(committedCents),
			remainingFree,
			recurringCommitments: commitments,
			revolutBalance: euros(revolut.cents),
			totalAssets: budget,
			account: 'Trade Republic',
			accountBalance: budget,
			assets: budget,
			balanceDate: revolut.anchorDay,
			assetDate: tr.anchorDay,
			utilityCompetenceVersion: 1,
		},
		transactions: legacyTransactions(data, month),
		plansV2: nativePlans,
		extraPlan: {
			allocations: nativeAllocations(data, month, currentMonth),
			links: data.overview.links,
			settlements: data.overview.settlements,
			budgetPolicies: data.rawMovements.map((r) => ({
				movement_source_row: r.source_row,
				treatment: r.treatment,
				recovery_json: r.recovery_json,
				description: r.description,
				amount: r.amount,
				actual_date: r.actual_date,
				status: r.status,
			})),
		},
		recurring: selected.breakdown
			.filter((b) => b.kind === 'fixed')
			.map((b) => ({ name: name(data.catalog, b.categoryId), estimate: euros(b.cents), treatment: 'Vincolata' })),
		extras: data.overview.extras.map((e) => ({
			row: e.source_row,
			name: e.name,
			total: e.total,
			start: e.start_month,
			end: e.end_month,
			status: e.status,
			account: e.payment_account,
			paidAt: e.paid_date,
			repeat: e.repeat_rule,
		})),
		candidates: [],
		categoryOptions: data.catalog.categories.filter((c) => !c.archived).map((c) => c.name),
	};
	return analytics ? mergeAnalytics(result, position, today) : result;
}
