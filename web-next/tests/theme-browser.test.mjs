import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

const geometry = (page) =>
	page.evaluate(() => {
		const rect = (selector) => {
			const b = document.querySelector(selector).getBoundingClientRect();
			return [b.x, b.y, b.width, b.height];
		};
		return {
			shell: rect('.app-shell'),
			nav: rect('.navigation'),
			main: rect('main'),
			heading: rect('h1'),
			overflow: document.documentElement.scrollWidth - innerWidth,
		};
	});
async function expectScheme(page, effective) {
	await page.waitForFunction(
		(wanted) => document.documentElement.dataset.theme === wanted && getComputedStyle(document.documentElement).colorScheme === wanted,
		effective,
	);
	const sample = await page.evaluate(() => {
		const style = getComputedStyle(document.documentElement);
		const nav = document.querySelector('.navigation');
		return {
			canvas: style.getPropertyValue('--canvas').trim(),
			glassInk: style.getPropertyValue('--lifeos-glass-nav-ink').trim(),
			glass: nav.getAttribute('data-lifeos-glass-role'),
		};
	});
	assert.equal(sample.canvas, effective === 'light' ? '#f2f2f2' : '#070707');
	assert.equal(sample.glassInk, effective === 'light' ? '#36434f' : '#e4e9ef');
	return sample;
}

test('theme restores legacy preference, follows OS in System, persists and does not change page geometry', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		for (const width of [320, 1440]) {
			const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: 'light', reducedMotion: 'reduce' });
			page.setDefaultTimeout(5000);
			const writes = [];
			page.on('request', (r) => {
				if (r.url().includes('/api/') && r.method() !== 'GET') writes.push(r.method());
			});
			await page.goto(app.url + '/?mobileNav=legacy#nutrition');
			await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
			await page.waitForFunction(
				() =>
					!Array.from(document.querySelectorAll('main [role="status"]')).some((x) =>
						/Aggiornamento\.|Caricamento/.test(x.textContent ?? ''),
					),
			);
			const mode = page.getByRole('combobox', { name: 'Tema', exact: true });
			await mode.waitFor();
			assert.equal(await mode.inputValue(), 'system');
			await expectScheme(page, 'light');
			const initial = await geometry(page);
			assert.equal(initial.overflow, 0);
			await mode.selectOption('dark');
			const sample = await expectScheme(page, 'dark');
			if (width < 768) {
				await page.locator('.navigation[data-lifeos-glass-role="floating"]').waitFor();
			} else assert.equal(sample.glass, null);
			assert.deepEqual(await geometry(page), initial, 'switch affects color only');
			await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
			await mode.selectOption('light');
			await expectScheme(page, 'light');
			assert.deepEqual(await geometry(page), initial);
			await page.reload();
			assert.equal(await mode.inputValue(), 'light', 'saved mode wins on reload');
			await expectScheme(page, 'light');
			await mode.selectOption('system');
			await expectScheme(page, 'dark');
			assert.equal(await page.evaluate(() => localStorage.getItem('life-theme')), null, 'System clears the legacy override');
			await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
			await expectScheme(page, 'light');
			await page.evaluate(() => localStorage.setItem('life-theme', 'dark'));
			await page.reload();
			assert.equal(await mode.inputValue(), 'dark', 'existing old-site preference is preserved');
			await expectScheme(page, 'dark');
			const size = await mode.boundingBox();
			assert.ok(size && size.width >= 44 && size.height >= 44);
			assert.deepEqual(writes, [], 'presentation preference must not write application data');
			await page.close();
		}
	} finally {
		await browser?.close();
		await app.close();
	}
});

test('theme remains usable when browser storage is blocked and follows changes in another tab', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const ctx = await browser.newContext({ colorScheme: 'dark', reducedMotion: 'reduce' });
		const first = await ctx.newPage(),
			second = await ctx.newPage();
		await Promise.all([first.goto(app.url), second.goto(app.url)]);
		const toggle = (page) => page.getByRole('combobox', { name: 'Tema', exact: true });
		await toggle(first).selectOption('light');
		await expectScheme(second, 'light');
		assert.equal(await toggle(second).inputValue(), 'light');
		await ctx.close();
		const isolated = await browser.newPage({ colorScheme: 'dark' });
		await isolated.addInitScript(() => {
			Object.defineProperty(window, 'localStorage', {
				get() {
					throw new DOMException('Denied', 'SecurityError');
				},
			});
		});
		await isolated.goto(app.url);
		await toggle(isolated).selectOption('light');
		await expectScheme(isolated, 'light');
		assert.ok(await isolated.getByText('Preferenza tema non salvata', { exact: false }).isVisible());
	} finally {
		await browser?.close();
		await app.close();
	}
});
