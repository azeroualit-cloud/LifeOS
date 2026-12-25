import { romeDay } from '../common/civil-date.mjs';
import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
import { settingEqual } from '../common/versioned-setting.mjs';
import { decodeDiary, decodeGoals } from '../nutrition/domain/diary.mjs';
import { planMicronutrients, systemPlan, shiftDay } from './scheduler-plan.mjs';
import { migrateAlerts } from './settings-domain.mjs';

// Snapshot the inputs and compare exact revisions in the atomic writer. No DDL, no writes to diary, no delivery.
export async function runServerAlerts(db, principal, scope, now = new Date()) {
	const today = romeDay(now);
	const [initialOwner, initialRows] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'"),
	]);
	requireSinglePrincipal(scope, initialOwner.results, principal);
	const initial = initialRows.results[0];
	if (!initial) return { status: 'unconfigured' };
	const preliminary = migrateAlerts(JSON.parse(initial.doc));
	const lookback = Math.max(
		0,
		...preliminary.rules
			.filter(
				(r) =>
					r?.enabled === true &&
					r.type === 'micronutrientBelow' &&
					Number.isInteger(r.params?.days) &&
					r.params.days >= 1 &&
					r.params.days <= 30,
			)
			.map((r) => 2 * r.params.days),
	);
	const [owner, alerts, revision, goals, targets, health, diary] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'"),
		db.prepare("SELECT rev FROM lo_revision110 WHERE area='food'"),
		db.prepare("SELECT key,doc,modified FROM web_settings WHERE key='nutrition-goals'"),
		db.prepare("SELECT key,doc,modified FROM web_settings WHERE key='nutrition-targets'"),
		db.prepare('SELECT MAX(received) AS received FROM web_health_samples'),
		lookback
			? db
					.prepare('SELECT * FROM web_food_diary WHERE deleted=0 AND day>=? AND day<? ORDER BY day,id LIMIT 20001')
					.bind(shiftDay(today, -lookback), today)
			: db.prepare('SELECT 1 WHERE 0'),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	const row = alerts.results[0];
	if (!row || row.doc !== initial.doc || row.modified !== initial.modified) return { status: 'conflict' };
	const raw = JSON.parse(row.doc);
	const doc = migrateAlerts(raw);
	if (
		doc.version !== 2 ||
		!Array.isArray(doc.rules) ||
		doc.rules.length > 200 ||
		!Number.isSafeInteger(revision.results[0]?.rev) ||
		!Number.isFinite(row.modified)
	)
		throw Error('Invalid scheduler snapshot');
	const checked = Date.parse(doc.system?.checked ?? '');
	if (Number.isFinite(checked) && checked > now.getTime()) return { status: 'stale' };
	let items = [],
		error = false;
	if (doc.rules.some((r) => r?.enabled === true && r.type === 'micronutrientBelow')) {
		try {
			if (diary.results.length > 20000) throw Error('Diary capacity');
			const groups = new Map();
			for (const r of diary.results) {
				const list = groups.get(r.day) ?? [];
				list.push(r);
				groups.set(r.day, list);
			}
			const days = new Map([...groups].map(([d, list]) => [d, decodeDiary(list, d)]));
			const { goals: settings } = decodeGoals([...goals.results, ...targets.results]);
			items = planMicronutrients(doc, days, settings.micro ?? {}, now);
		} catch {
			error = true;
		}
	}
	const { system, message } = systemPlan(doc, health.results[0]?.received, error, now);
	if (message && !items.some((x) => x.id === message.id)) items.push(message);
	const oldItems = Array.isArray(doc.inbox?.items) ? doc.inbox.items : [];
	const changed = !settingEqual(oldItems, items);
	const next = { ...doc, system, inbox: changed || !doc.inbox ? { generated: now.toISOString(), items } : doc.inbox };
	const semantic = (d) => ({ ...d, system: { ...d.system, checked: null } });
	if (settingEqual(semantic(raw), semantic(next)) && Number.isFinite(checked) && now.getTime() - checked < 6 * 3600000)
		return { status: 'unchanged', items: items.length };
	const snapshotGuard = (key) =>
		`((? IS NULL AND NOT EXISTS(SELECT 1 FROM web_settings WHERE key='${key}')) OR EXISTS(SELECT 1 FROM web_settings WHERE key='${key}' AND doc IS ? AND modified IS ?))`;
	const guardValues = (record) => [record?.doc ?? null, record?.doc ?? null, record?.modified ?? null];
	const result = await db
		.prepare(
			`UPDATE web_settings SET doc=?,modified=? WHERE key='alerts' AND doc=? AND modified=? AND (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND EXISTS(SELECT 1 FROM lo_revision110 WHERE area='food' AND rev=?) AND ${snapshotGuard('nutrition-goals')} AND ${snapshotGuard('nutrition-targets')} AND (SELECT MAX(received) FROM web_health_samples) IS ?`,
		)
		.bind(
			JSON.stringify(next),
			Math.max(Math.floor(row.modified) + 1, now.getTime()),
			row.doc,
			row.modified,
			principal,
			owner.results[0].revision,
			revision.results[0].rev,
			...guardValues(goals.results[0]),
			...guardValues(targets.results[0]),
			health.results[0]?.received ?? null,
		)
		.run();
	return { status: result.meta.changes === 1 ? 'written' : 'conflict', items: items.length };
}
