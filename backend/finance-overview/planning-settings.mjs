import { romeDay } from '../common/civil-date.mjs';
import { anchors, projectBalances } from './balances.mjs';
import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
import { sha256 } from '../common/hash.mjs';
import { stableJSON } from '../common/canonical-json.mjs';
const fields = [
	['Budget', 13, 14, 'goalCents', 100000000, true],
	['Budget', 14, 14, 'monthlySavingCents', 10000000, false],
	['LifeOS Settings', 1, 0, 'savingsTargetCents', 100000000, true],
];
const invalid = () => {
	throw Error('Invalid planning setting');
};
function readCents(v, max) {
	if (v === null || v === undefined || v === '') return null;
	const n = Number(v) * 100,
		c = Math.round(n);
	if (!Number.isFinite(n) || Math.abs(n - c) > 1e-6 || c < 0 || c > max) invalid();
	return c;
}
async function state(db, principal, scope, includeBalance = false) {
	const day = romeDay();
	const [owner, rows, balance] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(
			"SELECT sheet,row_number,values_json FROM source_rows WHERE (sheet='Budget' AND row_number IN (13,14)) OR (sheet='LifeOS Settings' AND row_number=1) ORDER BY sheet,row_number",
		),
		...(includeBalance ? [db.prepare(anchors).bind(day, day)] : []),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	const byKey = new Map(rows.results.map((r) => [r.sheet + ':' + r.row_number, r.values_json]));
	const inputs = fields.map(([sheet, row, col, name, max]) => {
		const raw = byKey.get(sheet + ':' + row) ?? null,
			doc = raw === null ? [] : JSON.parse(raw);
		if (!Array.isArray(doc)) invalid();
		return { sheet, row, col, name, max, raw, doc, cents: readCents(doc[col], max) };
	});
	const values = Object.fromEntries(inputs.map((i) => [i.name, i.cents]));
	return {
		inputs,
		values,
		token: await sha256(JSON.stringify(inputs.map((i) => [i.sheet, i.row, i.raw]))),
		balanceCents: balance ? (projectBalances(balance.results).find((x) => x.account === 'Trade Republic')?.cents ?? null) : null,
		day,
	};
}
export async function readPlanningSettings(db, principal, scope) {
	const s = await state(db, principal, scope, true);
	const monthsRemaining = 12 - Number(s.day.slice(5, 7));
	const projectionCents =
		s.balanceCents !== null && s.values.monthlySavingCents !== null ? s.balanceCents + s.values.monthlySavingCents * monthsRemaining : null;
	return {
		...s.values,
		token: s.token,
		balanceCents: s.balanceCents,
		monthsRemaining,
		projectionCents: Number.isSafeInteger(projectionCents) ? projectionCents : null,
		day: s.day,
	};
}
function normalized(input) {
	return Object.fromEntries(
		fields.map(([, , , name, max, nullable]) => {
			const v = input?.[name];
			if (v === null && nullable) return [name, null];
			if (!Number.isSafeInteger(v) || v < 0 || v > max || (name === 'savingsTargetCents' && v === 0)) invalid();
			return [name, v];
		}),
	);
}
async function cas(db, principal, old, values) {
	const gate = crypto.randomUUID();
	const checks = old.inputs.map((i) =>
		i.raw === null
			? 'NOT EXISTS(SELECT 1 FROM source_rows WHERE sheet=? AND row_number=?)'
			: 'EXISTS(SELECT 1 FROM source_rows WHERE sheet=? AND row_number=? AND values_json IS ?)',
	);
	const valuesForChecks = old.inputs.flatMap((i) => (i.raw === null ? [i.sheet, i.row] : [i.sheet, i.row, i.raw]));
	const proof = 'EXISTS(SELECT 1 FROM finance_planning_write_gates WHERE account_id=? AND gate=?)';
	const steps = [
		db
			.prepare(
				'INSERT INTO finance_planning_write_gates(account_id,gate) SELECT ?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ' +
					checks.join(' AND '),
			)
			.bind(principal, gate, principal, ...valuesForChecks),
	];
	for (const i of old.inputs) {
		if (values[i.name] === i.cents) continue;
		const next = Array.from(i.doc);
		while (next.length <= i.col) next.push('');
		next[i.col] = values[i.name] === null ? null : values[i.name] / 100;
		steps.push(
			db
				.prepare(
					'INSERT INTO source_rows(sheet,row_number,values_json) SELECT ?,?,? WHERE ' +
						proof +
						' ON CONFLICT(sheet,row_number) DO UPDATE SET values_json=excluded.values_json',
				)
				.bind(i.sheet, i.row, JSON.stringify(next), principal, gate),
		);
	}
	steps.push(db.prepare('DELETE FROM finance_planning_write_gates WHERE account_id=? AND gate=?').bind(principal, gate));
	return (await db.batch(steps))[0].meta.changes === 1;
}
export async function writePlanningSettings(db, principal, scope, input) {
	if (typeof input?.expectedToken !== 'string') invalid();
	const old = await state(db, principal, scope),
		values = normalized(input);
	if (stableJSON(old.values) === stableJSON(values)) return { status: 'applied' };
	if (input.expectedToken !== old.token) return { status: 'stale' };
	return (await cas(db, principal, old, values)) ? { status: 'applied' } : { status: 'stale' };
}
export async function writeLegacyPlanning(db, principal, scope, goal, saving, target, expected) {
	const old = await state(db, principal, scope);
	const values = normalized({
		goalCents: readCents(goal, 100000000),
		monthlySavingCents: readCents(saving, 10000000),
		savingsTargetCents: target === undefined ? old.values.savingsTargetCents : readCents(target, 100000000),
	});
	if (stableJSON(old.values) === stableJSON(values)) return true;
	if (old.inputs.some((i) => i.raw !== null) && expected !== old.token) throw Error('Planning revision required');
	if (!(await cas(db, principal, old, values))) throw Error('Planning revision conflict');
	return true;
}
