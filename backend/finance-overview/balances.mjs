const accounts = ['Trade Republic', 'Revolut'];
export const anchors = `WITH ranked AS (SELECT id,account,as_of_day,amount_cents,event_watermark,ROW_NUMBER() OVER(PARTITION BY account ORDER BY as_of_day DESC,id DESC) rn FROM account_balance_snapshots WHERE account IN ('Trade Republic','Revolut') AND as_of_day<=?) SELECT s.account,s.id,s.as_of_day,s.amount_cents,s.event_watermark,COALESCE(SUM(e.delta_cents),0) delta FROM ranked s LEFT JOIN account_balance_events e ON e.account=s.account AND e.id>s.event_watermark AND e.day<=? AND NOT(e.absorbed_snapshot_id IS NOT NULL AND e.absorbed_snapshot_id<=s.id) WHERE s.rn=1 GROUP BY s.account,s.id,s.as_of_day,s.amount_cents,s.event_watermark`;
export function projectBalances(rows) {
	return accounts.map((account) => {
		const s = rows.find((x) => x.account === account),
			cents =
				s && Number.isSafeInteger(s.amount_cents) && Number.isSafeInteger(s.delta) && Number.isSafeInteger(s.amount_cents + s.delta)
					? s.amount_cents + s.delta
					: null;
		return { account, cents, anchorDay: s?.as_of_day ?? null };
	});
}
