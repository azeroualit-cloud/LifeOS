import { links } from './existing.mjs';
export function destinationView(state, row) {
	try {
		const { payment, bill } = links(state, row.source_row),
			period = payment?.utilityPeriod ?? bill?.utilityPeriod ?? null,
			plan = payment ? state.plans?.[payment.planId] : null,
			treatment = row.treatment ?? 'auto',
			eligible =
				row.movement_type === 'Spesa' &&
				row.cents < 0 &&
				row.account === 'Trade Republic' &&
				row.status === 'Eseguito' &&
				!!row.safe_extra &&
				!row.transfer_id &&
				!!row.category_id &&
				(!payment || (payment.status === 'posted' && plan?.kind !== 'recovery'));
		return {
			eligible,
			destination: payment ? 'plan' : treatment === 'savings' ? 'savings' : treatment === 'recovery' ? 'recovery' : 'ordinary',
			planId: payment?.planId ?? null,
			paymentId: payment?.id ?? null,
			competenceMonths: payment?.competenceMonths ?? row.competence_months ?? 1,
			period,
			utilitySavingsCents: payment?.utilitySavingsCents ?? bill?.utilitySavingsCents ?? 0,
			billBudgetMonths: payment?.billBudgetMonths ?? bill?.billBudgetMonths ?? [],
			recovery: JSON.parse(row.recovery_json ?? '[]'),
		};
	} catch {
		return {
			eligible: false,
			destination: 'ordinary',
			planId: null,
			paymentId: null,
			competenceMonths: 1,
			period: null,
			utilitySavingsCents: 0,
			billBudgetMonths: [],
			recovery: [],
		};
	}
}
