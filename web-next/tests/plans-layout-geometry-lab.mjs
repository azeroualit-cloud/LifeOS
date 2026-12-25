import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedPlans } from '../../backend/finance-catalog/tests/plans-layout-fixture.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const s = await startAuthenticatedStage(),
	b = await chromium.launch({ channel: 'chrome', headless: true });
try {
	await seedPlans(s.DB);
	const p = await b.newPage({ viewport: { width: 375, height: 900 }, colorScheme: 'dark' });
	await s.authorize(p);
	await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
	await p.goto(s.url + '/#plans');
	await p.getByRole('button', { name: 'Completa registrazione', exact: true }).waitFor();
	await p.getByRole('button', { name: 'Nuovo piano', exact: true }).and(p.locator('button:enabled')).waitFor();
	const result = [];
	for (const width of [320, 375, 1440, 1792]) {
		await p.setViewportSize({ width, height: 900 });
		await p.evaluate(() => scrollTo(0, 0));
		result.push({
			width,
			geometry: await p
				.locator(
					'main > .page-header,main > .catalog-grid, main > .catalog-grid > .panel, main > .catalog-grid button, main > .catalog-grid .metric-grid,main > details:not(.web-layout-settings)',
				)
				.evaluateAll((els) =>
					els.map((e) => {
						const r = e.getBoundingClientRect();
						return { x: r.x, y: r.y, w: r.width, h: r.height, cols: getComputedStyle(e).gridTemplateColumns, text: e.textContent };
					}),
				),
			overflow: await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
		});
	}
	writeFileSync(join(process.env.TEMP, 'plans-layout-' + process.argv[2] + '.json'), JSON.stringify(result, null, 2));
	console.log(result.map((x) => [x.width, x.geometry.length, x.overflow]));
} finally {
	await b.close();
	await s.close();
}
