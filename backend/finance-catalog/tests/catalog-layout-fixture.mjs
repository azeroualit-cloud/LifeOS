export const longGroup = 'Gruppo sintetico spese domestiche, tecnologia e manutenzione straordinaria';
export const longCategory = 'Acquisti e ricambi per manutenzione domestica programmata e straordinaria';
export const archivedGroup = 'Gruppo storico archiviato';
export const archivedCategory = 'Categoria storica archiviata';
export const transferCategory = 'Trasferimento sintetico';
export async function seedCatalog(DB) {
	await DB.batch([
		DB.prepare(
			"INSERT INTO finance_category_groups_v2(account_id,id,name,sort_order,archived) VALUES('synthetic','long-g',?,88,0),('synthetic','archived-g',?,89,1)",
		).bind(longGroup, archivedGroup),
		DB.prepare(
			"INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind,archived) VALUES('synthetic','long-c','long-g',?,?,'expense',0),('synthetic','archived-c','archived-g',?,?,'expense',1),('synthetic','transfer-c','long-g',?,?,'transfer',0)",
		).bind(
			longCategory,
			longCategory.toLowerCase(),
			archivedCategory,
			archivedCategory.toLowerCase(),
			transferCategory,
			transferCategory.toLowerCase(),
		),
		DB.prepare(
			"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(500,'Etichetta storica fixture',-42,'2026-10-01','Trade Republic','Eseguito','Spesa','Fixture categoria storica'),(501,'Trasferimento storico fixture',10,'2026-10-01','Trade Republic','Eseguito','Trasferimento','Fixture trasferimento')",
		),
		DB.prepare(
			"INSERT INTO finance_movement_category_v2 VALUES('synthetic',500,'archived-c','Etichetta storica fixture','legacy',1),('synthetic',501,'transfer-c','Trasferimento storico fixture','legacy',1)",
		),
	]);
}
