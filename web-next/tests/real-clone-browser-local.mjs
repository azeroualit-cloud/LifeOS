import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { openExistingPrivateClone } from '../../backend/finance-catalog/local/sqlite-clone.mjs';
import { dispatchAPI } from '../../backend/http/dispatcher.mjs';
const folder = process.argv[2];
if (!folder) throw Error('Verified private clone required');
const clone = openExistingPrivateClone(folder);
const { principal } = JSON.parse(await readFile(join(folder, 'migration-rehearsal-private.json'), 'utf8'));
const context = { DB: clone.adapter, principal, ledgerScope: 'single-principal' },
	origin = 'https://lifeos-private-clone.invalid';
const routes = [
	'dashboard',
	'calendar',
	'activities',
	'nutrition',
	'overview',
	'bloom',
	'stats',
	'movements',
	'budget',
	'plans',
	'analysis',
	'catalog',
	'alerts',
	'guide',
];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
	const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
	let faults = [],
		api = [];
	page.on('pageerror', () => faults.push('pageerror'));
	await page.route('**/*', async (r) => {
		const u = new URL(r.request().url());
		if (u.origin !== origin) return r.abort();
		if (u.pathname.startsWith('/api/v2/')) {
			if (r.request().method() !== 'GET') return r.fulfill({ status: 503, body: 'Read only' });
			try {
				const response = await dispatchAPI(new Request(u), context);
				api.push({ path: u.pathname, status: response.status });
				return r.fulfill({
					status: response.status,
					headers: Object.fromEntries(response.headers),
					body: Buffer.from(await response.arrayBuffer()),
				});
			} catch {
				api.push({ path: u.pathname, status: 500 });
				return r.fulfill({ status: 500, body: 'Unavailable' });
			}
		}
		const asset = u.pathname === '/' ? 'index.html' : /^\/assets\/[A-Za-z0-9._-]+\.(js|css)$/.test(u.pathname) ? u.pathname.slice(1) : null;
		if (!asset) return r.fulfill({ status: 404, body: '' });
		const body = await readFile(new URL('../dist/' + asset, import.meta.url));
		return r.fulfill({
			status: 200,
			contentType: asset.endsWith('.js') ? 'application/javascript' : asset.endsWith('.css') ? 'text/css' : 'text/html',
			body,
		});
	});
	for (const width of [320, 393, 2560]) {
		await page.setViewportSize({ width, height: width > 500 ? 1440 : 852 });
		for (const route of routes) {
			faults = [];
			api = [];
			await page.goto(origin + '/?private-check=' + width + '-' + route + '#' + route);
			await page.locator('main h1').waitFor();
			await page.waitForFunction(
				() => !Array.from(document.querySelectorAll('[role=status]')).some((e) => e.textContent?.startsWith('Aggiornamento')),
			);
			await page.waitForLoadState('networkidle');
			const layout = await page.evaluate(() => ({
				viewport: innerWidth,
				scrollWidth: document.documentElement.scrollWidth,
				alerts: document.querySelectorAll('[role=alert]').length,
			}));
			results.push({
				route,
				width,
				overflow: layout.scrollWidth > layout.viewport + 1,
				alerts: layout.alerts,
				errors: faults.length,
				failedAPI: api.filter((x) => x.status !== 200).map((x) => x.path),
			});
		}
	}
	await writeFile(join(folder, 'real-browser-layout-private.json'), JSON.stringify(results, null, 2));
	const errors = results.filter((r) => r.overflow || r.errors || r.failedAPI.length || r.alerts);
	console.log(JSON.stringify({ views: results.length, issues: errors }, null, 2));
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
	clone.close();
}
