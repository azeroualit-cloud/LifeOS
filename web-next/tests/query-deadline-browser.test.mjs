import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { fileURLToPath } from 'node:url';
const keyA = '/api/query?key=A',
	keyB = '/api/query?key=B';
const root = fileURLToPath(new URL('../', import.meta.url));
const state = async (p) => JSON.parse(await p.locator('#state').textContent());
const wait = async (p, expected) =>
	p.waitForFunction((expected) => {
		const el = document.querySelector('#state');
		if (!el) return false;
		const q = JSON.parse(el.textContent);
		return Object.entries(expected).every(([k, v]) => JSON.stringify(q[k]) === JSON.stringify(v));
	}, expected);
const deferred = () => {
	let resolve;
	const promise = new Promise((r) => (resolve = r));
	return { promise, resolve };
};
async function probe(run, middleware) {
	const server = await createServer({
		root,
		configFile: false,
		plugins: middleware
			? [
					{
						name: 'query-test-stream',
						configureServer(s) {
							s.middlewares.use(middleware);
						},
					},
				]
			: [],
		server: { host: '127.0.0.1', port: 0, strictPort: false },
		logLevel: 'error',
	});
	let browser;
	try {
		await server.listen();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage();
		page.setDefaultTimeout(5000);
		await page.clock.install();
		await run(page, `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/use-query-harness.html`);
	} finally {
		await browser?.close();
		await server.close();
	}
}
test('read deadline releases hung request, late response does not revive data, manual retry succeeds', () =>
	probe(async (p, url) => {
		const entered = deferred(),
			release = deferred();
		let count = 0;
		await p.route('**/api/query?*', async (r) => {
			count++;
			if (count === 1) {
				entered.resolve();
				await release.promise;
				try {
					await r.fulfill({ json: { value: 'late' } });
				} catch {}
			} else await r.fulfill({ json: { value: 'fresh' } });
		});
		await p.goto(url);
		await entered.promise;
		await wait(p, { key: keyA, loading: true, data: null });
		try {
			await p.clock.fastForward(10001);
			await wait(p, { key: keyA, loading: false, data: null, failure: { kind: 'timeout' }, denied: false });
			assert.equal(count, 1, 'no automatic retry');
			release.resolve();
			await p.clock.fastForward(100);
			assert.equal((await state(p)).data, null);
			await p.getByRole('button', { name: 'Refresh' }).click();
			await wait(p, { key: keyA, loading: false, data: { value: 'fresh' }, failure: null, denied: false });
			assert.equal(count, 2);
		} finally {
			release.resolve();
		}
	}));
test('auth denial is sticky exactly per key, failure class is specific, and only valid success clears denial', () =>
	probe(async (p, url) => {
		let reply = { json: { value: 'initial' } },
			count = 0;
		await p.route('**/api/query?*', async (r) => {
			count++;
			if (reply.abort) await r.abort('failed');
			else await r.fulfill(reply);
		});
		await p.goto(url);
		await wait(p, { key: keyA, data: { value: 'initial' }, loading: false });
		async function refresh(next, kind, denied, status) {
			reply = next;
			await p.getByRole('button', { name: 'Refresh' }).click();
			await wait(p, { key: keyA, data: null, loading: false, denied, failure: { kind, ...(status ? { status } : {}) } });
		}
		await refresh({ status: 401, body: 'Unauthorized' }, 'unauthorized', true, 401);
		await refresh({ status: 500, body: 'failure' }, 'server', true, 500);
		await refresh({ abort: true }, 'network', true);
		await refresh({ status: 200, json: { unexpected: true } }, 'invalid', true);
		await refresh({ status: 429, body: 'rate limited' }, 'rate-limited', true, 429);
		await refresh({ status: 403, body: 'Forbidden' }, 'forbidden', true, 403);
		assert.equal(count, 7, 'one request per explicit attempt');
		reply = { status: 500, body: 'failure' };
		await p.getByRole('button', { name: 'B', exact: true }).click();
		await wait(p, { key: keyB, data: null, loading: false, denied: false, failure: { kind: 'server', status: 500 } });
		reply = { json: { value: 'valid' } };
		await p.getByRole('button', { name: 'A', exact: true }).click();
		await wait(p, { key: keyA, data: { value: 'valid' }, loading: false, denied: false, failure: null });
	}));

test('deadline aborts a live HTTP response body after headers, not only a pending fetch', () => {
	const entered = deferred(),
		closed = deferred();
	return probe(
		async (p, url) => {
			await p.goto(url);
			await entered.promise;
			await wait(p, { key: keyA, loading: true, data: null });
			await p.clock.fastForward(10001);
			await wait(p, { key: keyA, loading: false, data: null, failure: { kind: 'timeout' }, denied: false });
			await Promise.race([closed.promise, new Promise((_, reject) => setTimeout(() => reject(Error('body socket not closed')), 3000))]);
		},
		(req, res, next) => {
			if (req.url !== keyA) return next();
			res.writeHead(200, { 'content-type': 'application/json' });
			res.write('{"value":"');
			res.once('close', () => closed.resolve());
			entered.resolve();
		},
	);
});
test('read switching invalidates prior requests; sticky denial blocks stale data during retry', () =>
	probe(async (p, url) => {
		const entered = deferred(),
			release = deferred(),
			retryEntered = deferred(),
			retryRelease = deferred();
		let countA = 0;
		await p.route('**/api/query?*', async (r) => {
			if (r.request().url().endsWith(keyB)) return r.fulfill({ json: { value: 'B' } });
			countA++;
			if (countA === 1) {
				entered.resolve();
				await release.promise;
				try {
					await r.fulfill({ json: { value: 'late A' } });
				} catch {}
				return;
			}
			if (countA === 2) return r.fulfill({ status: 403, body: 'Forbidden' });
			retryEntered.resolve();
			await retryRelease.promise;
			try {
				await r.fulfill({ json: { value: 'new A' } });
			} catch {}
		});
		try {
			await p.goto(url);
			await entered.promise;
			await wait(p, { key: keyA, data: null, loading: true });
			await p.getByRole('button', { name: 'B', exact: true }).click();
			await wait(p, { key: keyB, data: { value: 'B' }, loading: false });
			release.resolve();
			await p.clock.fastForward(100);
			assert.deepEqual((await state(p)).data, { value: 'B' });
			await p.getByRole('button', { name: 'A', exact: true }).click();
			await wait(p, { key: keyA, data: null, loading: false, denied: true });
			await p.getByRole('button', { name: 'Refresh' }).click();
			await retryEntered.promise;
			await wait(p, { key: keyA, data: null, loading: true, denied: true });
			retryRelease.resolve();
			await wait(p, { key: keyA, data: { value: 'new A' }, loading: false, denied: false, failure: null });
		} finally {
			release.resolve();
			retryRelease.resolve();
		}
	}));

test('Finance page releases disabled refresh and shows bounded timeout instead of fabricated balances', async () => {
	const app = await startLocal(),
		entered = deferred(),
		release = deferred();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
		p.setDefaultTimeout(5000);
		await p.clock.install();
		let count = 0;
		await p.route('**/api/v2/finance/overview?*', async (r) => {
			count++;
			if (count === 1) {
				entered.resolve();
				await release.promise;
				try {
					await r.continue();
				} catch {}
			} else await r.continue();
		});
		await p.goto(app.url + '/#overview');
		await entered.promise;
		const refresh = p.getByRole('button', { name: 'Aggiorna', exact: true });
		assert.equal(await refresh.isDisabled(), true);
		await p.clock.fastForward(10001);
		await p.getByText('Tempo di attesa esaurito. Riprova.', { exact: true }).waitFor();
		assert.equal(await refresh.isEnabled(), true);
		assert.equal(await p.getByRole('heading', { name: 'Patrimonio dei conti', exact: true }).count(), 0);
		release.resolve();
		await refresh.click();
		await p.getByRole('heading', { name: 'Patrimonio dei conti', exact: true }).waitFor();
		assert.equal(count, 2);
	} finally {
		release.resolve();
		await browser?.close();
		await app.close();
	}
});
