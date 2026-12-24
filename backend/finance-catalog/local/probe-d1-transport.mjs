import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
// Only the existing Wrangler credential is used, in memory, with api.cloudflare.com.
// Never print authorization headers or arbitrary API response bodies.
async function authToken() {
	if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
	for (const p of [
		join(homedir(), '.wrangler', 'config', 'default.toml'),
		join(homedir(), '.config', '.wrangler', 'config', 'default.toml'),
		process.env.APPDATA && join(process.env.APPDATA, '.wrangler', 'config', 'default.toml'),
	].filter(Boolean)) {
		let text;
		try {
			text = await readFile(p, 'utf8');
		} catch {
			continue;
		}
		const match = /^\s*oauth_token\s*=\s*("(?:[^"\\]|\\.)*")\s*$/m.exec(text);
		if (match) return JSON.parse(match[1]);
	}
	throw Error('No existing Wrangler session. Run wrangler whoami to refresh login.');
}
const token = await authToken();
async function call(path, body) {
	assert.ok(
		/^\/(?:accounts)(?:\/[a-f0-9]{32}\/d1\/database(?:\/[a-f0-9-]{36}\/query)?)?(?:\?[^#]*)?$/.test(path),
		'Unexpected API destination',
	);
	const response = await fetch('https://api.cloudflare.com/client/v4' + path, {
		method: body ? 'POST' : 'GET',
		headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
		redirect: 'error',
		...(body ? { body: JSON.stringify(body) } : {}),
	});
	const data = await response.json();
	if (!response.ok || !data.success) throw Error('Cloudflare D1 API request denied (HTTP ' + response.status + ')');
	return data.result;
}
const dbId = process.argv[2];
assert.match(dbId, /^[a-f0-9-]{36}$/);
const accounts = await call('/accounts?per_page=50');
let account;
for (const a of accounts) {
	// Verify exact existing database identifier, never infer from a name.
	const dbs = await call('/accounts/' + a.id + '/d1/database?per_page=50');
	if (dbs.some((d) => d.uuid === dbId || d.id === dbId)) {
		assert.ok(!account, 'Ambiguous database');
		account = a.id;
	}
}
assert.ok(account, 'Database not found in authorized account');
const path = '/accounts/' + account + '/d1/database/' + dbId + '/query';
const data = await call(path, {
	batch: [
		{
			sql: 'SELECT length(?) AS n,typeof(CAST(? AS INTEGER)) AS number_type,typeof(?) AS null_type',
			params: ['x'.repeat(78214), 137, null],
		},
		{ sql: "SELECT COUNT(*) AS n FROM sqlite_schema WHERE type='table' AND name='movements'", params: [] },
	],
});
assert.equal(data[0].results[0].n, 78214);
assert.equal(data[0].results[0].number_type, 'integer');
assert.equal(data[0].results[0].null_type, 'null');
assert.equal(data[1].results[0].n, 1);
console.log(
	JSON.stringify({
		exactDatabaseVerified: true,
		parameterizedBatch: true,
		largestSyntheticParameterBytes: 78214,
		typedParams: true,
		readOnly: true,
	}),
);
