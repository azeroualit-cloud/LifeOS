import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

for (const [name, engine] of [
	['chromium', chromium],
	['webkit', webkit],
])
	test(`${name}: mobile sidebar exposes shared routes, closes safely and restores usable full-width content`, async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			browser = await engine.launch(name === 'chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			for (const width of [320, 375, 600, 767]) {
				const page = await browser.newPage({
					viewport: { width, height: width === 600 ? 480 : 812 },
					colorScheme: width === 375 ? 'dark' : 'light',
					reducedMotion: 'reduce',
					isMobile: true,
					hasTouch: true,
				});
				page.setDefaultTimeout(4500);
				await stage.authorize(page);
				await page.goto(stage.url + '/?mobileNav=sidebar#nutrition');
				await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
				const opener = page.getByRole('button', { name: 'Apri navigazione' });
				await opener.waitFor();
				let geometry = await page.evaluate(() => {
					const nav = document.querySelector('.navigation'),
						view = document.querySelector('.view');
					const r = nav.getBoundingClientRect(),
						v = view.getBoundingClientRect();
					return {
						top: r.top,
						height: r.height,
						width: v.width,
						viewport: innerWidth,
						bottom: parseFloat(getComputedStyle(document.querySelector('.app-shell')).paddingBottom),
						padding: document.documentElement.style.scrollPaddingBottom,
					};
				});
				assert.ok(geometry.top >= 0 && geometry.top < 10 && geometry.height <= 82, JSON.stringify(geometry));
				assert.equal(geometry.width, geometry.viewport);
				assert.ok(geometry.bottom < 24 && !geometry.padding, JSON.stringify(geometry));
				if (process.env.LIFEOS_NAV_CAPTURE && name === 'chromium' && width === 375) {
					await page.getByRole('button', { name: 'Aggiungi voce', exact: true }).waitFor();
					await page.screenshot({ path: join(process.env.LIFEOS_NAV_CAPTURE, 'mobile-sidebar-closed.png') });
				}
				await opener.focus();
				await opener.press('Enter');
				const dialog = page.getByRole('dialog', { name: 'Navigazione LifeOS' });
				await dialog.waitFor();
				assert.equal(await dialog.getByRole('link').count(), 14);
				assert.equal(await dialog.getByRole('link', { name: 'Nutrizione', exact: true }).getAttribute('aria-current'), 'page');
				assert.equal(await dialog.getByRole('button', { name: 'Nascondi importi' }).count(), 1);
				assert.equal(await dialog.getByRole('combobox', { name: 'Tema', exact: true }).count(), 1);
				const theme = dialog.getByRole('combobox', { name: 'Tema', exact: true });
				await theme.scrollIntoViewIfNeeded();
				assert.ok(
					await theme.evaluate((e) => {
						const r = e.getBoundingClientRect();
						return r.width >= 44 && r.height >= 44 && r.bottom <= innerHeight;
					}),
				);
				await dialog.getByRole('button', { name: 'Chiudi navigazione' }).scrollIntoViewIfNeeded();
				await dialog.evaluate((e) => (e.scrollTop = 0));
				assert.equal(await dialog.evaluate((e) => getComputedStyle(e).animationName), 'none');
				assert.equal(await page.locator('html').getAttribute('data-theme'), width === 375 ? 'dark' : 'light');
				const bounds = await dialog.evaluate((e) => {
					const r = e.getBoundingClientRect();
					return {
						x: r.x,
						right: r.right,
						width: r.width,
						h: r.height,
						scroll: e.scrollWidth,
						client: e.clientWidth,
						viewport: innerWidth,
						links: [...e.querySelectorAll('a')].map((a) => a.getBoundingClientRect().height),
					};
				});
				assert.ok(
					bounds.x >= 0 &&
						bounds.x < 16 &&
						bounds.right <= bounds.viewport - 20 &&
						bounds.width >= 240 &&
						bounds.scroll <= bounds.client &&
						bounds.links.every((h) => h >= 44),
					JSON.stringify(bounds),
				);
				if (process.env.LIFEOS_NAV_CAPTURE && name === 'chromium' && width === 375)
					await page.screenshot({ path: join(process.env.LIFEOS_NAV_CAPTURE, 'mobile-sidebar-open.png') });
				await page.keyboard.press('Escape');
				await dialog.waitFor({ state: 'hidden' });
				assert.equal(await opener.evaluate((e) => e === document.activeElement), true);
				await opener.click();
				await dialog.getByRole('link', { name: 'Piani', exact: true }).click();
				await dialog.waitFor({ state: 'hidden' });
				await page.getByRole('heading', { name: 'Piani', exact: true }).waitFor();
				await page.waitForFunction(() => document.activeElement === document.querySelector('.view h1'));
				await opener.click();
				assert.equal(await dialog.getByRole('link', { name: 'Piani', exact: true }).getAttribute('aria-current'), 'page');
				await page.mouse.click(width - 5, 100);
				await dialog.waitFor({ state: 'hidden' });
				assert.equal(await opener.evaluate((e) => e === document.activeElement), true);
				await opener.click();
				await dialog.getByRole('button', { name: 'Chiudi navigazione' }).click();
				await dialog.waitFor({ state: 'hidden' });
				if (width === 600) {
					await opener.click();
					await page.setViewportSize({ width: 850, height: 480 });
					await dialog.waitFor({ state: 'hidden' });
					await page.getByRole('navigation', { name: 'Navigazione' }).getByRole('button', { name: 'Sezioni Finanza' }).waitFor();
					assert.notEqual(await page.locator('html').evaluate((e) => getComputedStyle(e).overflow), 'hidden');
				}
				await page.close();
			}
			const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
			await stage.authorize(desktop);
			await desktop.goto(stage.url + '/?mobileNav=sidebar#nutrition');
			await desktop.getByRole('button', { name: 'Sezioni Finanza' }).waitFor();
			assert.equal(await desktop.getByRole('button', { name: 'Apri navigazione' }).count(), 0);
			await desktop.close();
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
