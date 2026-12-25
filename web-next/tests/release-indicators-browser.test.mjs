import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

const published = 'https://lifeos.a-zeroual-it.workers.dev';
const release = 'lifeos-rework-v2-20261224';

// The established local release test intercepts the complete production-shaped
// origin; no request is sent to production. All content is synthetic.
for (const colorScheme of ['dark', 'light']) {
	test('release indicators have visible centered glyphs without changing touch targets (' + colorScheme + ')', async () => {
		const stage = await startLocal();
		let browser;
		try {
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			for (const width of [320, 375, 1440, 1792]) {
				const page = await browser.newPage({ viewport: { width, height: 780 }, colorScheme, reducedMotion: 'reduce' });
				await page.route('**/*', async (r) => {
					const url = new URL(r.request().url());
					if (url.origin !== published && url.origin !== stage.url) return r.abort();
					const response = await fetch(stage.url + url.pathname + url.search, {
						method: r.request().method(),
						headers: { 'content-type': r.request().headers()['content-type'] || 'application/json' },
						...(r.request().postData() ? { body: r.request().postData() } : {}),
					});
					let body = Buffer.from(await response.arrayBuffer());
					if (url.pathname === '/') body = Buffer.from(body.toString('utf8').replace('</head>', '<meta name="lifeos-published-release" content="' + release + '"></head>'));
					await r.fulfill({ status: response.status, contentType: response.headers.get('content-type') || 'text/plain', body });
				});
				await page.goto(published);
				const dialog = page.getByRole('dialog', { name: 'Novità LifeOS' });
				await dialog.waitFor();
				const dots = dialog.locator('.release-indicators .button');
				assert.equal(await dots.count(), 5);
				for (let active = 0; active < 5; active++) {
					if (active > 0) {
						await dots.nth(active).focus();
						await dots.nth(active).press('Enter');
						await dialog.getByText(active + 1 + ' / 5', { exact: true }).waitFor();
					}
					const geometry = await dots.evaluateAll((elements) => elements.map((b) => {
						const box = b.getBoundingClientRect(), dot = b.querySelector('span').getBoundingClientRect();
						return { active: b.getAttribute('aria-current') === 'step', width: box.width, height: box.height,
							dotWidth: dot.width, dotHeight: dot.height,
							dx: (dot.left + dot.right - box.left - box.right) / 2,
							dy: (dot.top + dot.bottom - box.top - box.bottom) / 2 };
					}));
					console.log(JSON.stringify({ colorScheme, width, active, geometry }));
					for (let i = 0; i < 5; i++) {
						const selected = i === active;
						assert.deepEqual(geometry[i], { active: selected, width: 44, height: 44,
							dotWidth: selected ? 12 : 8, dotHeight: selected ? 12 : 8, dx: 0, dy: 0 });
					}
					assert.equal(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth), true);
				}
				await page.keyboard.press('Escape');
				await dialog.waitFor({ state: 'hidden' });
				await page.close();
			}
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
}
