import { navLink, revealNav, closeNav } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('failed lazy route JavaScript preserves shell, focus, other routes and explicit reload recovery without writes', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		const chunk = /\/assets\/NutritionPage-[A-Za-z0-9_-]+\.js$/;
		let writes = 0,
			failedChunks = 0,
			chunkRequests = 0;
		page.on('request', (r) => {
			if (new URL(r.url()).pathname.startsWith('/api/') && r.method() !== 'GET') writes++;
			if (chunk.test(r.url())) chunkRequests++;
		});
		const deny = async (route) => {
			failedChunks++;
			await route.abort('failed');
		};
		await page.route(chunk, deny);
		await page.goto(app.url);
		await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
		const nav = page.getByRole('navigation', { name: 'Navigazione' });
		const link = async (name) => (await revealNav(page)).getByRole('link', { name, exact: true });
		const scope = (await (await fetch(app.url + '/api/v2/dashboard?day=2026-10-05')).json()).clientScope;
		const journalKey = `lifeos:v2:${scope}:create`;
		const journal = JSON.stringify({
			version: 1,
			scope,
			request: { requestId: '00000000-0000-4000-8000-000000000910', name: 'Pending synthetic entry' },
		});
		await page.evaluate(
			({ key, value }) => {
				localStorage.setItem(key, value);
				window.routeRecoverySentinel = 'original document';
			},
			{ key: journalKey, value: journal },
		);
		const failed = page.waitForEvent('requestfailed', { predicate: (r) => chunk.test(r.url()) });
		await navLink(page, 'Nutrizione');
		await failed;
		// Wait for either React's baseline root removal or the candidate fallback, not an arbitrary sleep.
		await page.waitForFunction(() => !document.querySelector('.app-shell') || !!document.querySelector('.view [role="alert"]'));
		assert.equal(await nav.count(), 1, 'the navigation shell must survive route chunk rejection');
		const unavailable = page.getByRole('heading', { name: 'Nutrizione non disponibile', exact: true });
		await unavailable.waitFor();
		assert.equal(await unavailable.evaluate((e) => document.activeElement === e), true, 'failed route heading receives focus');
		assert.equal(await (await revealNav(page)).getByRole('link').count(), 14);
		assert.equal(await (await link('Nutrizione')).getAttribute('aria-current'), 'page');
		await closeNav(page);
		await page
			.getByRole('alert')
			.getByText(/Non siamo riusciti a caricare questa sezione/)
			.waitFor();
		const reload = page.getByRole('button', { name: 'Ricarica pagina', exact: true });
		assert.equal(await reload.isEnabled(), true);
		assert.ok(failedChunks >= 1);
		assert.equal(chunkRequests, failedChunks);
		const failedVisitRequests = chunkRequests;
		// A different, not-yet-loaded successful chunk opens without reloading the shell.
		await navLink(page, 'Guida');
		const guide = page.getByRole('heading', { name: 'Guida', exact: true });
		await guide.waitFor();
		assert.equal(await guide.evaluate((e) => document.activeElement === e), true);
		assert.equal(await page.evaluate(() => window.routeRecoverySentinel), 'original document');
		assert.equal(await page.getByRole('alert').count(), 0);
		await page.unroute(chunk, deny);
		// React lazy caches the rejected import. Revisiting still offers recovery, but cannot loop or reload automatically.
		await navLink(page, 'Nutrizione');
		await unavailable.waitFor();
		assert.equal(chunkRequests, failedVisitRequests, 'revisit neither retries the cached import nor loops');
		assert.equal(await page.evaluate(() => window.routeRecoverySentinel), 'original document');
		// Explicit reload starts a new document and fetches the previously blocked route normally.
		await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), reload.click()]);
		await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
		assert.equal(await nav.count(), 1);
		assert.equal(await (await link('Nutrizione')).getAttribute('aria-current'), 'page');
		await closeNav(page);
		assert.equal(await page.evaluate(() => window.routeRecoverySentinel), undefined);
		assert.ok(chunkRequests > failedVisitRequests, 'explicit reload requests the real route chunk again');
		assert.equal(await page.evaluate((key) => localStorage.getItem(key), journalKey), journal);
		assert.equal(writes, 0, 'recovery does not send write requests');
		assert.equal(await app.DB.prepare('SELECT count(*) n FROM os_routine_checks').first('n'), 0);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await app.close();
	}
});

test('optional release-dialog chunk failure cannot remove the application or consume acknowledgement', async () => {
	const app = await startLocal();
	let browser;
	const published = 'https://lifeos.a-zeroual-it.workers.dev',
		id = 'lifeos-rework-v2-20261224',
		key = 'lifeos-release-seen:' + id;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		let deny = true;
		const releaseChunk = /\/assets\/ReleaseDialog-[A-Za-z0-9_-]+\.js$/;
		// Every production-shaped request is answered from loopback synthetic fixture; no real website network traffic.
		await page.route('**/*', async (r) => {
			const u = new URL(r.request().url());
			if (u.origin !== published) return r.abort();
			if (deny && releaseChunk.test(u.pathname)) return r.abort('failed');
			const response = await fetch(app.url + u.pathname + u.search);
			let body = Buffer.from(await response.arrayBuffer());
			if (u.pathname === '/')
				body = Buffer.from(body.toString('utf8').replace('</head>', `<meta name="lifeos-published-release" content="${id}"></head>`));
			await r.fulfill({ status: response.status, contentType: response.headers.get('content-type') || 'text/plain', body });
		});
		const failure = page.waitForEvent('requestfailed', { predicate: (r) => releaseChunk.test(r.url()) });
		await page.goto(published);
		await failure;
		// Root removal is the baseline failure, not merely a missing dialog.
		await page.waitForFunction(() => !document.querySelector('.app-shell') || !!document.querySelector('.view h1'));
		const nav = page.getByRole('navigation', { name: 'Navigazione' });
		assert.equal(await nav.count(), 1, 'optional chunk rejection must not unmount the application shell');
		await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
		await navLink(page, 'Guida');
		await page.getByRole('heading', { name: 'Guida', exact: true }).waitFor();
		assert.equal(await page.getByRole('dialog').count(), 0);
		assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), null);
		deny = false;
		await page.reload();
		await page.getByRole('dialog', { name: /Novit/ }).waitFor();
		assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), null);
	} finally {
		await browser?.close();
		await app.close();
	}
});
