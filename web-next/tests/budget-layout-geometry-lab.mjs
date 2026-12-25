import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const stage = await startAuthenticatedStage(),
	b = await chromium.launch({ channel: 'chrome', headless: true });
try {
	const p = await b.newPage({ viewport: { width: 375, height: 900 }, colorScheme: 'dark' });
	await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
	await stage.authorize(p);
	await p.goto(stage.url + '/#budget');
	await p.locator('[data-budget-value=remaining]').waitFor();
	await p.waitForFunction(
		() => !Array.from(document.querySelectorAll('main [role=status]')).some((e) => e.textContent?.startsWith('Aggiornamento')),
	);
	const result = [];
	for (const width of [320, 375, 1440, 1792]) {
		await p.setViewportSize({ width, height: 900 });
		await p.evaluate(() => window.scrollTo(0, 0));
		const geometry = await p.evaluate(() => {
			const selectors = [
				'.page-header',
				'.budget-hero',
				'.budget-hero > .panel:first-child',
				'.budget-hero > .metric-grid',
				'.budget-detail-grid',
				'.budget-detail-grid > .panel:first-child',
				'.budget-detail-grid > .panel:last-child',
				'[data-budget-value=remaining]',
				'[data-budget-value=salary]',
				'[data-budget-value=committed]',
				'[data-budget-value=spent]',
			];
			return Object.fromEntries(
				selectors.map((s) => {
					const e = document.querySelector(s),
						r = e.getBoundingClientRect();
					return [
						s,
						{
							x: r.x,
							y: r.y,
							w: r.width,
							h: r.height,
							cols: getComputedStyle(e).gridTemplateColumns,
							text: e.matches('[data-budget-value]') ? e.textContent : null,
						},
					];
				}),
			);
		});
		result.push({ width, geometry });
	}
	writeFileSync(join(process.env.TEMP, 'budget-layout-' + (process.argv[2] || 'baseline') + '.json'), JSON.stringify(result, null, 2));
	console.log('captured', result.length);
} finally {
	await b.close();
	await stage.close();
}
