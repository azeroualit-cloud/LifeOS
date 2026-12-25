import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const routes = {
	dashboard: 'Dashboard',
	calendar: 'Calendario',
	activities: 'Attivit\u00e0',
	nutrition: 'Nutrizione',
	overview: 'Patrimonio e flussi',
	bloom: 'Bloom',
	stats: 'Salute e statistiche',
	movements: 'Movimenti',
	budget: 'Budget',
	plans: 'Piani',
	analysis: 'Analisi',
	catalog: 'Categorie',
	alerts: 'Avvisi',
	guide: 'Guida',
};
test('all route layouts stay within viewport at 320/375/768/960/1440/1920 CSS px, light and dark; primary touch targets at least 44px', async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 780 }, reducedMotion: 'reduce' });
		page.setDefaultTimeout(7500);
		await app.authorize(page);
		await page.goto(app.url);
		const failures = [];
		for (const colorScheme of ['light', 'dark']) {
			await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
			for (const width of [320, 375, 768, 960, 1440, 1920]) {
				await page.setViewportSize({ width, height: 900 });
				for (const [id, title] of Object.entries(routes)) {
					await page.evaluate((id) => (location.hash = id), id);
					await page.getByRole('heading', { name: title, exact: true }).first().waitFor();
					if (id === 'catalog') await page.getByText('Benzina', { exact: true }).waitFor();
					await page.waitForFunction(
						() =>
							!Array.from(document.querySelectorAll('main [role="status"]')).some((x) =>
								/Aggiornamento\.|Caricamento/.test(x.textContent ?? ''),
							),
					);
					const issues = await page.evaluate(() => {
						const root = document.documentElement;
						const targets = [...document.querySelectorAll('.button,.navigation a,main a[href^="#"]')].filter(
							(e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden',
						);
						return {
							overflow: root.scrollWidth - innerWidth,
							short: targets
								.map((e) => ({
									label: e.textContent?.trim().slice(0, 40),
									w: e.getBoundingClientRect().width,
									h: e.getBoundingClientRect().height,
								}))
								.filter((x) => x.w < 43.9 || x.h < 43.9),
						};
					});
					if (issues.overflow > 0 || issues.short.length) failures.push({ id, width, colorScheme, ...issues });
				}
			}
		}
		assert.deepEqual(failures, []);
	} finally {
		await browser?.close();
		await app.close();
	}
});
