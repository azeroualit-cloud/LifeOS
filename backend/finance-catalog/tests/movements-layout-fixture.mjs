export const month = '2026-10';
export const longDescription = 'Pagamento sintetico manutenzione annuale, assicurazione automobile e riparazioni straordinarie';
export async function seedMovements(DB) {
	await DB.batch([
		DB.prepare(
			"WITH RECURSIVE seq(n) AS (SELECT 500 UNION ALL SELECT n+1 FROM seq WHERE n<552) INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) SELECT n,'Benzina',-3,'2026-10-30','Trade Republic','Eseguito','Spesa','Fixture '||n FROM seq",
		),
		DB.prepare('UPDATE movements SET description=?, amount=-42.37 WHERE source_row=552').bind(longDescription),
		DB.prepare(
			"INSERT INTO finance_movement_category_v2 SELECT 'synthetic',source_row,'fuel','Benzina','manual',1 FROM movements WHERE source_row BETWEEN 500 AND 552",
		),
	]);
}
