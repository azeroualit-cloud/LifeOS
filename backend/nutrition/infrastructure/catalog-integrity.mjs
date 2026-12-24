export const foodIntegrityStatements = () => [
	"CREATE TRIGGER IF NOT EXISTS web_foods_tombstone AFTER DELETE ON web_foods BEGIN INSERT OR REPLACE INTO web_food_tombstones(id,at) VALUES(old.id,strftime('%Y-%m-%dT%H:%M:%fZ','now')); END;",
	...['web_foods', 'web_foods_app'].map(
		(table) =>
			`CREATE TRIGGER IF NOT EXISTS food_no_resurrect_${table} BEFORE INSERT ON ${table} WHEN EXISTS(SELECT 1 FROM web_food_tombstones WHERE id=NEW.id COLLATE NOCASE) BEGIN SELECT RAISE(ABORT,'Food permanently deleted'); END;`,
	),
	"CREATE TRIGGER IF NOT EXISTS food_case_identity BEFORE INSERT ON web_foods WHEN EXISTS(SELECT 1 FROM web_foods WHERE id=NEW.id COLLATE NOCASE AND id<>NEW.id) BEGIN SELECT RAISE(ABORT,'Ambiguous food identity'); END;",
];
