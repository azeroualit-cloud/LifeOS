import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const primary = ['Dashboard', 'Calendario', 'Nutrizione', 'Finanza'];
const secondary = ['Attività', 'Bloom', 'Salute', 'Movimenti', 'Budget', 'Piani', 'Analisi', 'Categorie', 'Avvisi', 'Guida'];
for (const [name, engine] of [
	['chromium', chromium],
	['webkit', webkit],
])
	test(`${name}: fixed mobile navigation preview exposes every route without clipped primary links`, async () => {
		const s = await startAuthenticatedStage();
		let browser;
		try {
			browser = await engine.launch(name === 'chromium' ? { channel: 'chrome', headless: true } : { headless: true });
			for (const width of [320, 375, 600]) {
				const page = await browser.newPage({ viewport: { width, height: 812 }, reducedMotion: 'reduce' });
				page.setDefaultTimeout(5000);
				await s.authorize(page);
				if (process.env.LIFEOS_NAV_CAPTURE && name === 'chromium' && width === 375) {
					await page.goto(s.url + '/#nutrition');
					await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
					await page.waitForFunction(() =>
						[...document.querySelectorAll('main button')].some((b) => b.textContent === 'Aggiungi voce' && !b.disabled),
					);
					await page.screenshot({ path: join(process.env.LIFEOS_NAV_CAPTURE, 'mobile-nav-before.png') });
				}
				await page.goto(s.url + '/?mobileNav=1#nutrition');
				await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
				const nav = page.getByRole('navigation', { name: 'Navigazione', exact: true });
				const more = nav.getByRole('button', { name: /^Altro/ });
				assert.equal(await nav.getByRole('link').count(), 4);
				await more.waitFor();
				for (const label of primary) assert.equal(await nav.getByRole('link', { name: label, exact: true }).count(), 1);
				const geometry = await nav.evaluate((e) => {
					const box = e.getBoundingClientRect();
					return [...e.querySelectorAll(':scope > .mobile-nav-items > :is(a,button)')].map((n) => {
						const r = n.getBoundingClientRect();
						return {
							w: r.width,
							h: r.height,
							inside: r.left >= box.left - 0.1 && r.right <= box.right + 0.1,
							clipped: n.scrollWidth > n.clientWidth,
						};
					});
				});
				assert.equal(geometry.length, 5);
				assert.ok(
					geometry.every((g) => g.w >= 44 && g.h >= 44 && g.inside && !g.clipped),
					JSON.stringify(geometry),
				);
				assert.equal(await nav.evaluate((e) => e.scrollWidth <= e.clientWidth), true);
				if (process.env.LIFEOS_NAV_CAPTURE && name === 'chromium' && width === 375) {
					await page.waitForFunction(() =>
						[...document.querySelectorAll('main button')].some((b) => b.textContent === 'Aggiungi voce' && !b.disabled),
					);
					await page.screenshot({ path: join(process.env.LIFEOS_NAV_CAPTURE, 'mobile-nav-preview.png') });
				}
				await more.focus();
				await more.press('Enter');
				const dialog = page.getByRole('dialog', { name: 'Tutte le sezioni' });
				await dialog.waitFor();
				if (process.env.LIFEOS_NAV_CAPTURE && name === 'chromium' && width === 375)
					await page.screenshot({ path: join(process.env.LIFEOS_NAV_CAPTURE, 'mobile-nav-menu.png') });
				for (const label of secondary) assert.equal(await dialog.getByRole('link', { name: label, exact: true }).count(), 1);
				assert.equal(await dialog.getByRole('button', { name: 'Nascondi importi' }).count(), 1);
				assert.equal(await dialog.getByRole('combobox', { name: 'Tema', exact: true }).count(), 1);
				await page.keyboard.press('Escape');
				await dialog.waitFor({ state: 'hidden' });
				assert.equal(await more.evaluate((e) => e === document.activeElement), true);
				await more.click();
				await dialog.getByRole('link', { name: 'Piani', exact: true }).click();
				await page.getByRole('heading', { name: 'Piani', exact: true }).waitFor();
				await dialog.waitFor({ state: 'hidden' });
				await page.waitForFunction(() => document.activeElement === document.querySelector('.view h1'));
				assert.match(await more.getAttribute('aria-label'), /Piani/);
				await more.click();
				assert.equal(await dialog.getByRole('link', { name: 'Piani', exact: true }).getAttribute('aria-current'), 'page');
				await dialog.getByRole('button', { name: 'Chiudi sezioni' }).click();
				await page.close();
			}
			const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
			await s.authorize(desktop);
			await desktop.goto(s.url + '/?mobileNav=1#nutrition');
			assert.equal(await desktop.getByRole('button', { name: /^Altro/ }).count(), 0);
			await desktop.getByRole('button', { name: 'Sezioni Finanza' }).waitFor();
			await desktop.close();
		} finally {
			await browser?.close();
			await s.close();
		}
	});
