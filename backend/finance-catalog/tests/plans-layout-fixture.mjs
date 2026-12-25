export const month = '2026-10';
export const names = [
	'Fondo attivo riparazioni',
	'Piano concluso',
	'Fondo annuale manutenzione automobile assicurazione e spese supplementari',
	'Altro piano attivo',
];
export async function seedPlans(DB) {
	const plans = Object.fromEntries(
		names.map((name, i) => {
			const id = 'fixture-plan-' + i;
			return [
				id,
				{
					id,
					name,
					category: 'Manutenzione',
					categoryId: 'service',
					kind: 'fund',
					status: i === 1 ? 'closed' : 'active',
					startMonth: '2026-09',
					endMonth: i === 1 ? '2026-09' : null,
					amountCents: 10000 + i * 5000,
					intervalMonths: 1,
					rateChanges: [],
				},
			];
		}),
	);
	const payments = Object.fromEntries(
		['pending', 'deleting', 'posted'].map((status, i) => {
			const id = 'fixture-payment-' + i;
			return [
				id,
				{
					id,
					planId: 'fixture-plan-0',
					requestId: id,
					settlementKey: id,
					status,
					amountCents: 1234 + i,
					date: month + '-15',
					cycleMonth: month,
					competenceMonths: 1,
					existingMovementId: null,
					movementId: null,
				},
			];
		}),
	);
	await DB.prepare('INSERT INTO finance_plans_v2_state VALUES(1,1,?)')
		.bind(JSON.stringify({ plans, payments, commands: {} }))
		.run();
}
