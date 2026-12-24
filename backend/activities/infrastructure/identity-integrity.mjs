export const activityIntegrityStatements = () => [
	"CREATE TRIGGER IF NOT EXISTS activity_no_resurrect BEFORE INSERT ON os_activity_identity WHEN EXISTS(SELECT 1 FROM os_activity_tombstones WHERE uid=NEW.uid) BEGIN SELECT RAISE(ABORT,'Activity permanently deleted'); END;",
	"CREATE TRIGGER IF NOT EXISTS activity_no_resurrect_update BEFORE UPDATE OF uid ON os_activity_identity WHEN EXISTS(SELECT 1 FROM os_activity_tombstones WHERE uid=NEW.uid) BEGIN SELECT RAISE(ABORT,'Activity permanently deleted'); END;",
];
