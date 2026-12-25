import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
const published = 'https://lifeos.a-zeroual-it.workers.dev',
	id = 'lifeos-rework-v2-20261224',
	key = 'lifeos-release-seen:' + id;
// All requests to the production-shaped URL are intercepted and answered from
// the loopback synthetic fixture. There is NO request to production.
test('release carousel appears once on a published artifact, keyboard and reduced motion work; staging cannot consume acknowledgement', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 780 }, reducedMotion: 'reduce' });
		page.setDefaultTimeout(5000);
		await page.route('**/*', async (r) => {
			const u = new URL(r.request().url());
			if (u.origin !== published && u.origin !== s.url) return r.abort();
			const response = await fetch(s.url + u.pathname + u.search, {
				method: r.request().method(),
				headers: { 'content-type': r.request().headers()['content-type'] || 'application/json' },
				...(r.request().postData() ? { body: r.request().postData() } : {}),
			});
			const contentType = response.headers.get('content-type') || 'text/plain';
			let body = Buffer.from(await response.arrayBuffer());
			if (u.pathname === '/')
				body = Buffer.from(body.toString('utf8').replace('</head>', '<meta name="lifeos-published-release" content="' + id + '"></head>'));
			await r.fulfill({ status: response.status, contentType, body });
		});
		await page.goto(s.url);
		await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
		assert.equal(await page.getByRole('dialog', { name: 'Novità LifeOS' }).count(), 0);
		assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), null);
		await page.goto(published);
		const dialog = page.getByRole('dialog', { name: 'Novità LifeOS' });
		await dialog.waitFor();
		assert.equal(await dialog.getByText('1 / 5', { exact: true }).count(), 1);
		assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), null);
		await page.keyboard.press('ArrowRight');
		await dialog.getByText('2 / 5', { exact: true }).waitFor();
		await dialog.getByRole('button', { name: 'Avanti', exact: true }).click();
		await dialog.getByText('3 / 5', { exact: true }).waitFor();
		await dialog.getByRole('heading', { name: 'Analisi e anteprima avvisi' }).waitFor();
		await dialog.getByText(/Le regole IF\/AND\/OR si possono valutare senza inviare notifiche/).waitFor();
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('ArrowRight');
		await dialog.getByText('5 / 5', { exact: true }).waitFor();
		assert.equal(await dialog.evaluate((e) => getComputedStyle(e).animationName), 'none');
		await page.keyboard.press('Escape');
		await dialog.waitFor({ state: 'hidden' });
		assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), '1');
		await page.reload();
		await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
		assert.equal(await dialog.count(), 0);
	} finally {
		await browser?.close();
		await s.close();
	}
});
