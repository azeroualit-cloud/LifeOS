import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiPaths, dispatchAPI } from '../../http/dispatcher.mjs';
test('API registry only accepts declared paths and rejects unauthenticated contexts before domain reads', async () => {
	assert.equal(new Set(apiPaths).size, apiPaths.length);
	assert.equal(apiPaths.length, 52);
	assert.ok(apiPaths.includes('/api/v2/finance/suggest'));
	assert.ok(apiPaths.includes('/api/v2/finance/plans/quote'));
	assert.ok(apiPaths.includes('/api/v2/settings/web-layout'));
	for (const path of apiPaths) {
		const x = await dispatchAPI(new Request('https://example.test' + path), {});
		assert.equal(x.status, 401);
	}
	const response = await dispatchAPI(new Request('https://example.test/api/v2/nutrition/unlisted?day=2026-10-01'), {
		principal: 'synthetic',
	});
	assert.equal(response.status, 404);
});
