import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { startStageWorker } from './stage-worker.mjs';
const bytes = await readFile(process.argv[2]);
assert.equal(createHash('sha256').update(bytes).digest('hex'), '2d761c3803551ca282154d0a3e18c48937238e6db48dcd6d10da4d249d1429a6');
const path = join(await mkdtemp(join(tmpdir(), 'lifeos-native-frozen-')), 'worker.mjs');
await writeFile(path, bytes);
const legacy = (await import(pathToFileURL(path).href)).default;
const stage = await startStageWorker();
try {
	const origin = 'https://local-private.invalid',
		headers = {
			authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
			origin,
			'content-type': 'application/json',
			'x-lifeos-plans-version': '2',
		};
	const post = (path, input, extra = {}) =>
		stage.mf.dispatchFetch(origin + path, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(input) });
	const oldPost = (path, input) =>
		legacy.fetch(
			new Request(origin + path, { method: 'POST', headers, body: JSON.stringify(input) }),
			{ DB: stage.DB, APP_PASSWORD: stage.password },
			{ waitUntil() {} },
		);
	const stack = { id: 'synthetic-stack', name: 'Morning', items: [{ foodID: 'synthetic-magnesium', name: 'Magnesium', quantity: 2 }] };
	const initial = { stacks: [stack] };
	assert.equal((await post('/api/saveSettings', ['supplement-stacks', initial, Date.now() - 100])).status, 200);
	const oldRead = await oldPost('/api/getSettings', ['supplement-stacks']);
	assert.equal(oldRead.status, 200);
	const oldSnapshot = await oldRead.json();
	assert.deepEqual(oldSnapshot.doc.stacks, [stack]);
	const web = await (await stage.mf.dispatchFetch(origin + '/api/v2/nutrition/stacks', { headers })).json();
	const update = { ...stack, items: [{ ...stack.items[0], quantity: 3 }] };
	const saved = await post(
		'/api/v2/nutrition/stacks',
		{ expectedToken: web.token, stacks: [update] },
		{ 'x-lifeos-scope': web.clientScope },
	);
	assert.equal(saved.status, 200);
	const stale = await oldPost('/api/saveSettings', ['supplement-stacks', oldSnapshot.doc, Date.now() + 1000]);
	assert.equal(stale.status, 200);
	const returned = await stale.json();
	const after = await (await stage.mf.dispatchFetch(origin + '/api/v2/nutrition/stacks', { headers })).json();
	const overwritten = after.stacks[0].items[0].quantity === 2;
	assert.equal(overwritten, true, 'If this is fixed, replace this reproduction with a cross-gateway regression test');
	console.log(
		JSON.stringify({
			frozenNativeBlindOverwrite: overwritten,
			legacyReportedSaved: returned.saved,
			webWritePreviouslyConfirmed: true,
			syntheticOnly: true,
		}),
	);
} finally {
	await stage.close();
}
