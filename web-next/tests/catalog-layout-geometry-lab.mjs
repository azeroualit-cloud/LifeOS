import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedCatalog, longCategory } from '../../backend/finance-catalog/tests/catalog-layout-fixture.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const s = await startAuthenticatedStage(),
	b = await chromium.launch({ channel: 'chrome', headless: true });
try {
	await seedCatalog(s.DB);
	const p = await b.newPage({ viewport: { width: 375, height: 900 }, colorScheme: 'dark' });
	await s.authorize(p);
	await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
	await p.goto(s.url + '/#catalog');
	await p.getByText(longCategory, { exact: true }).waitFor();
	await p.getByRole('button', { name: 'Nuovo gruppo', exact: true }).and(p.locator('button:enabled')).waitFor();
	await p.getByLabel('Quinta scheda iPhone', { exact: true }).waitFor({ state: 'attached' });
	const result = [];
	for (const width of [320, 375, 1440, 1792]) {
		await p.setViewportSize({ width, height: 900 });
		await p.evaluate(() => scrollTo(0, 0));
		result.push({
			width,
			geometry: await p
				.locator(
					'main > .page-header,main > .catalog-grid, main > .catalog-grid > .panel, main > .catalog-grid .category-row, main > .catalog-grid button,main > .panel',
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
	writeFileSync(join(process.env.TEMP, 'catalog-layout-' + process.argv[2] + '.json'), JSON.stringify(result, null, 2));
	console.log(result.map((x) => [x.width, x.geometry.length, x.overflow, x.geometry[1]?.cols]));
} finally {
	await b.close();
	await s.close();
}
