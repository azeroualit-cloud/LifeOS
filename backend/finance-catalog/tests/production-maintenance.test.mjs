import { test } from 'node:test';
import assert from 'node:assert/strict';
import maintenance from '../../production/maintenance.mjs';
test('cutover maintenance cannot touch any data or accept a queued write', async () => {
	const env = new Proxy(
		{},
		{
			get() {
				throw Error('Maintenance must not access any binding');
			},
		},
	);
	for (const [method, path] of [
		['GET', '/'],
		['GET', '/login'],
		['POST', '/auth/login'],
		['POST', '/api/getFinanceOverview'],
		['POST', '/api/saveSettings'],
		['POST', '/api/importHealthSamples'],
		['GET', '/api/v2/finance/catalog'],
		['POST', '/api/v2/nutrition/day'],
		['GET', '/assets/main.js'],
	]) {
		const r = await maintenance.fetch(new Request('https://maintenance.invalid' + path, { method }), env);
		assert.equal(r.status, 503, path);
		assert.equal(r.headers.get('cache-control'), 'no-store');
		assert.equal(r.headers.get('retry-after'), '120');
		if (path !== '/') assert.match((await r.json()).error, /pending writes not accepted/);
	}
});
