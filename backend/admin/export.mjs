import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
import { sha256 } from '../common/hash.mjs';
import { stableJSON } from '../common/canonical-json.mjs';
// Explicitly exported user data. No auth, receipts, transient gates, internal
// tokens, arbitrary SQL identifiers, or opaque settings/metadata dumps.
const tables = Object.freeze({
	movements: ['Movimenti', 'source_row'],
	account_balance_snapshots: ['Saldi', 'id'],
	account_balance_events: ['Eventi saldo', 'id'],
	finance_categories_v2: ['Categorie finanziarie', 'account_id,id'],
	finance_category_groups_v2: ['Gruppi finanziari', 'account_id,id'],
	finance_movement_category_v2: ['Classificazione movimenti', 'account_id,movement_source_row'],
	extraordinary: ['Spese straordinarie', 'source_row'],
	extraordinary_cycles: ['Scadenze straordinarie', 'id'],
	extraordinary_allocations: ['Allocazioni', 'cycle_id,month'],
	os_categories: ['Categorie attività', 'key'],
	os_tasks: ['Attività', 'id'],
	os_events: ['Eventi', 'id'],
	os_event_repeat: ['Ripetizioni eventi', 'event_id'],
	os_event_occurrences: ['Eccezioni eventi', 'event_id,day'],
	os_shifts: ['Turni', 'day'],
	os_activity_identity: ['Identità attività', 'uid'],
	os_routines: ['Routine', 'id'],
	os_routine_checks: ['Completamenti routine', 'routine_id,day'],
	web_food_diary: ['Diario alimentare', 'id'],
	web_foods: ['Alimenti', 'id'],
	web_foods_app: ['Metadati alimenti', 'id'],
	web_health_samples: ['Salute', 'uuid'],
	web_bloom_items: ['Note Bloom', 'id'],
	web_bloom_collections: ['Raccolte Bloom', 'id'],
	web_bloom_app: ['Metadati Bloom', 'id'],
	web_alert_log: ['Storico avvisi', 'id'],
	source_rows: ['Dati storici importati', 'sheet,row_number'],
});
export async function readAdminStatus(db, principal, scope) {
	const names = Object.keys(tables),
		[owner, last, ...counts] = await db.batch([
			db.prepare(scopeQuery),
			db.prepare('SELECT MAX(actual_date) d FROM movements'),
			...names.map((name) => db.prepare(`SELECT COUNT(*) n FROM ${name}`)),
		]);
	requireSinglePrincipal(scope, owner.results, principal);
	const result = names.map((name, i) => ({ name, label: tables[name][0], rows: Number(counts[i].results[0]?.n) }));
	if (result.some((r) => !Number.isSafeInteger(r.rows) || r.rows < 0)) throw Error('Admin status unavailable');
	return {
		tables: result,
		exportKind: 'selected-data-snapshot',
		bytes: null,
		lastMovement: last.results[0]?.d ?? null,
		limits: null,
		auth: 'Authenticated principal',
		time: new Date().toISOString(),
	};
}
export async function readExport(db, principal, scope, table) {
	if (typeof table !== 'string' || !Object.hasOwn(tables, table)) throw Error('Invalid export table');
	const [owner, rs] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(`SELECT * FROM ${table} ORDER BY ${tables[table][1]} LIMIT 10001`),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (rs.results.length > 10000) throw Error('Export capacity exceeded');
	const serialized = stableJSON(rs.results);
	if (new TextEncoder().encode(serialized).length > 2000000) throw Error('Export capacity exceeded');
	return {
		version: 1,
		kind: 'selected-data-snapshot',
		table,
		label: tables[table][0],
		snapshotToken: await sha256(JSON.stringify([table, serialized])),
		complete: true,
		rows: rs.results,
	};
}
export async function legacyExport(db, principal, scope, table, offset, expectedToken) {
	if (!Number.isSafeInteger(offset) || offset < 0 || offset % 200 !== 0 || offset > 10000) throw Error('Invalid export page');
	const snapshot = await readExport(db, principal, scope, table);
	if ((offset > 0 || expectedToken != null) && expectedToken !== snapshot.snapshotToken) throw Error('Export changed; start again');
	return {
		table,
		offset,
		rows: snapshot.rows.slice(offset, offset + 200),
		done: offset + 200 >= snapshot.rows.length,
		snapshotToken: snapshot.snapshotToken,
	};
}
