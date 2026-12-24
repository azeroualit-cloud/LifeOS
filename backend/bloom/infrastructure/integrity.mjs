export const bloomIntegrityStatements = () => [
	...['web_bloom_items', 'web_bloom_app'].map(
		(table) =>
			`CREATE TRIGGER IF NOT EXISTS prevent_resurrect_${table} BEFORE INSERT ON ${table} WHEN EXISTS(SELECT 1 FROM web_bloom_v2_tombstones t WHERE t.id=NEW.id) BEGIN SELECT RAISE(ABORT,'Bloom item permanently deleted'); END;`,
	),
	"CREATE TRIGGER IF NOT EXISTS prevent_resurrect_bloom_collection BEFORE INSERT ON web_bloom_collections WHEN EXISTS(SELECT 1 FROM web_bloom_collection_tombstones WHERE id=NEW.id) BEGIN SELECT RAISE(ABORT,'Bloom collection permanently deleted'); END;",
	...['INSERT', 'UPDATE OF tags'].map(
		(event, i) =>
			`CREATE TRIGGER IF NOT EXISTS prevent_deleted_bloom_tag_${i} BEFORE ${event} ON web_bloom_items WHEN EXISTS(SELECT 1 FROM json_each(NEW.tags) j JOIN web_bloom_collection_tombstones t ON t.id=j.value) BEGIN SELECT RAISE(ABORT,'Bloom collection permanently deleted'); END;`,
	),
];
