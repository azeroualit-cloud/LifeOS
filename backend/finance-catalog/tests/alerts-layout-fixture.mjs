import { currentRomeMonth, previousMonth } from '../../finance-catalog/domain/trends.mjs';
export const month = currentRomeMonth();
export const ruleName = 'Soglia spesa sintetica per carburante e manutenzione programmata';
export const futureName = 'Regola futura da preservare senza reinterpretazione';
export const logTitle = 'Avviso sintetico da registro storico';
export const logBody =
	'Testo storico sintetico che descrive il confronto delle spese osservate rispetto ai mesi precedenti e conserva dettagli sul periodo di riferimento e sulle soglie; nessuna notifica viene inviata da questa prova. Il registro conserva l’intero testo senza troncamenti.';
export async function seedAlerts(DB) {
	const doc = {
		version: 2,
		rules: [
			{
				id: 'fuel-layout-rule',
				name: ruleName,
				type: 'categoryOver',
				enabled: true,
				time: '19:00',
				delivery: 'quiet',
				params: { category: 'Benzina', categoryId: 'fuel', amount: 150, future: true },
			},
			{
				id: 'recurring-layout-rule',
				name: 'Spesa ricorrente sintetica',
				type: 'recurringOver',
				enabled: true,
				params: { percent: 25, euro: 15, frequency: 1 },
				delivery: 'sound',
			},
			{ id: 'future-layout-rule', name: futureName, type: 'future-type', enabled: false, params: { x: 1 } },
		],
		system: { checked: 'synthetic' },
		weekly: { enabled: true },
	};
	await DB.batch([
		DB.prepare("INSERT INTO web_settings VALUES('alerts',?,1000)").bind(JSON.stringify(doc)),
		DB.prepare("INSERT INTO web_alert_log(id,rule,at,title,body) VALUES('log-fixture','fuel-layout-rule',?,?,?)").bind(
			month + '-01T10:00:00Z',
			logTitle,
			logBody,
		),
		DB.prepare("INSERT INTO finance_budget_fixed_v2 VALUES('synthetic','fuel',10000)"),
		DB.prepare('UPDATE movements SET amount=-100,actual_date=? WHERE source_row=1').bind(previousMonth(month, 3) + '-01'),
	]);
	for (const [row, m, amount] of [
		[500, previousMonth(month, 2), -110],
		[501, previousMonth(month, 1), -230],
		[502, month, -500],
	]) {
		await DB.batch([
			DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(?,'Benzina',?,?,'Trade Republic','Eseguito','Spesa')",
			).bind(row, amount, m + '-01'),
			DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'fuel','Benzina','manual',1)").bind(row),
		]);
	}
}
