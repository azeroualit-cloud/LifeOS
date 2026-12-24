import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, constants } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openExistingPrivateClone, sqliteAdapter } from './sqlite-clone.mjs';
import { legacyFinanceOverview } from '../../finance-overview/legacy-read.mjs';
import { romeDay } from '../../common/civil-date.mjs';
const folder = process.argv[2],
	oldPath = process.argv[3];
const bytes = await readFile(oldPath);
if (createHash('sha256').update(bytes).digest('hex') !== '12d13b32111eb4c20c330277d0a41872f12e4fccf7292c3a0f6634fc7317d044')
	throw Error('Unexpected frozen web Worker');
const old = await import(pathToFileURL(oldPath).href);
const path = join(folder, 'legacy-comparison-' + randomUUID() + '.sqlite');
copyFileSync(join(folder, 'verification-clone.sqlite'), path, constants.COPYFILE_EXCL);
const oldDB = new DatabaseSync(path);
oldDB.exec('PRAGMA foreign_keys=ON;PRAGMA journal_mode=MEMORY;PRAGMA synchronous=OFF;');
const oldAdapter = sqliteAdapter(oldDB),
	next = openExistingPrivateClone(folder),
	{ principal } = JSON.parse(await readFile(join(folder, 'migration-rehearsal-private.json'), 'utf8'));
const password = 'private-local-comparison-' + randomUUID(),
	base = 'https://local-private.invalid',
	headers = {
		origin: base,
		'content-type': 'application/json',
		authorization: 'Basic ' + Buffer.from('nas:' + password).toString('base64'),
	};
const day = romeDay(),
	cur = day.slice(0, 7);
const fields = [
	'monthlySalary',
	'monthlyCommitted',
	'monthlySpent',
	'monthlyRemaining',
	'budget',
	'committedCurrent',
	'remainingFree',
	'revolutBalance',
	'totalAssets',
	'accountBalance',
	'assets',
];
// The frozen Worker is never allowed to fetch any external network content.
globalThis.fetch = async () => {
	throw Error('Network disabled for private clone replay');
};
const periods = Number(process.argv[4] ?? 12);
if (!Number.isSafeInteger(periods) || periods < 1 || periods > 36) throw Error('Invalid comparison window');
const results = [];
try {
	for (let offset = 0; offset < periods; offset++) {
		const d = new Date(Date.UTC(Number(cur.slice(0, 4)), Number(cur.slice(5)) - 1 - offset, 1)),
			year = d.getUTCFullYear(),
			month = d.getUTCMonth() + 1,
			label = year + '-' + String(month).padStart(2, '0');
		const r = await old.default.fetch(
			new Request(base + '/api/getFinanceOverview', { method: 'POST', headers, body: JSON.stringify([year, month]) }),
			{ DB: oldAdapter, APP_PASSWORD: password },
			{ waitUntil() {} },
		);
		if (r.status !== 200) {
			results.push({ month: label, oldStatus: r.status });
			continue;
		}
		const a = (await r.json()).summary;
		let b;
		try {
			b = (await legacyFinanceOverview(next.adapter, principal, 'single-principal', year, month, day)).summary;
		} catch (e) {
			results.push({
				month: label,
				newError: e.message,
				legacySalaryZero: a.monthlySalary === 0,
				legacyEquation: Math.round(a.monthlyRemaining * 100) === Math.round((a.monthlySalary - a.monthlyCommitted - a.monthlySpent) * 100),
			});
			continue;
		}
		const differences = [];
		for (const field of fields) {
			if (typeof a?.[field] !== 'number' || typeof b?.[field] !== 'number') differences.push({ field, reason: 'non-numeric' });
			else if (Math.round(a[field] * 100) !== Math.round(b[field] * 100))
				differences.push({ field, deltaCents: Math.round(b[field] * 100) - Math.round(a[field] * 100) });
		}
		results.push({ month: label, differences });
	}
	await writeFile(join(folder, 'finance-parity-private.json'), JSON.stringify(results, null, 2));
	console.log(
		JSON.stringify(
			{
				periods: results.length,
				matched: results.filter((x) => x.differences?.length === 0).length,
				blocked: results.filter((x) => !x.differences).length,
				discrepancies: results
					.filter((x) => x.differences?.length)
					.map((x) => ({ month: x.month, fields: x.differences.map((y) => y.field) })),
			},
			null,
			2,
		),
	);
} finally {
	oldDB.close();
	next.close();
}
