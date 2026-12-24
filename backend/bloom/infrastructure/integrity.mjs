export const bloomIntegrityStatements = () =>
	['web_bloom_items', 'web_bloom_app'].map(
		(table) =>
			`CREATE TRIGGER IF NOT EXISTS prevent_resurrect_${table} BEFORE INSERT ON ${table} WHEN EXISTS(SELECT 1 FROM web_bloom_v2_tombstones t WHERE t.id=NEW.id) BEGIN SELECT RAISE(ABORT,'Bloom item permanently deleted'); END;`,
	);
