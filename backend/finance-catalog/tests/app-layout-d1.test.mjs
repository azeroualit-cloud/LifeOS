import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';

test('iPhone fifth tab is configured only with valid shared setting and revision', async () => {
	const stage = await startStageWorker();
	try {
		const base = 'http://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin: base,
				'content-type': 'application/json',
			};
		const get = (path) => stage.mf.dispatchFetch(base + path, { headers });
		const post = (path, input, scope) =>
			stage.mf.dispatchFetch(base + path, {
				method: 'POST',
				headers: { ...headers, ...(scope ? { 'x-lifeos-scope': scope } : {}) },
				body: JSON.stringify(input),
			});
		const doc = { tabSlot: 'finance', unrelatedPreference: { preserve: 1 } };
		await stage.DB.prepare("INSERT INTO web_settings VALUES('app-layout',?,1000)").bind(JSON.stringify(doc)).run();
		const path = '/api/v2/settings/app-layout';
		const response = await get(path);
		assert.equal(response.status, 200);
		const old = await response.json();
		assert.equal(old.tabSlot, 'finance');
		assert.equal((await post(path, { expectedToken: old.token, tabSlot: 'calendar' }, old.clientScope)).status, 400);
		assert.equal((await post(path, { expectedToken: old.token, tabSlot: 'bloom' }, old.clientScope)).status, 200);
		const read = await (await post('/api/getSettings', ['app-layout'])).json();
		assert.deepEqual(read.doc, { tabSlot: 'bloom', unrelatedPreference: { preserve: 1 } });
		assert.equal((await post(path, { expectedToken: old.token, tabSlot: 'finance' }, old.clientScope)).status, 409);
		assert.equal((await post('/api/saveSettings', ['app-layout', doc, Date.now() + 1])).status, 409);
		assert.equal((await (await get(path)).json()).tabSlot, 'bloom');
	} finally {
		await stage.close();
	}
});
