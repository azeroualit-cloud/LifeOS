import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const day = '2026-10-15',
	widths = [320, 360, 375, 393, 414, 430, 767, 768, 769, 1024, 1440, 1920];
const exact = (name) => ({ name, exact: true });
test('Long Health and Nutrition charts keep every actual observation in their own content width', { timeout: 60000 }, async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		await app.DB.batch([
			app.DB.prepare(
				"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES('00000000-0000-4000-8000-000000000022','HKQuantityTypeIdentifierStepCount',?,?,?,?, 'count')",
			).bind(day + 'T10:00:00Z', day + 'T10:00:00Z', day, 0),
			app.DB.prepare(
				"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES('00000000-0000-4000-8000-000000000023','HKQuantityTypeIdentifierStepCount',?,?,?,?, 'count')",
			).bind('2026-10-14T10:00:00Z', '2026-10-14T10:00:00Z', '2026-10-14', 12000),
			app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)').bind(
				'00000000-0000-4000-8000-000000000701',
				day,
				day + 'T12:00:00Z',
				'Synthetic zero observation',
				0,
				1,
				1,
				JSON.stringify({ nutrientValues: { magnesium: 0 } }),
			),
			app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)').bind(
				'00000000-0000-4000-8000-000000000702',
				'2026-10-14',
				'2026-10-14T12:00:00Z',
				'Synthetic known observation',
				2345,
				1,
				1,
				JSON.stringify({ nutrientValues: { magnesium: 75 } }),
			),
		]);
		browser =
			process.env.LIFEOS_GRID_BROWSER === 'webkit'
				? await webkit.launch({ headless: true })
				: await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
		await app.authorize(page);
		page.setDefaultTimeout(7500);
		await page.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
		const failures = [];
		for (const kind of ['stats', 'nutrition']) {
			await page.goto(app.url + '/#' + kind);
			await page.getByLabel('Giorno', { exact: true }).fill(day);
			if (kind === 'stats') await page.getByLabel('Indicatore', { exact: true }).selectOption('steps');
			else await page.getByRole('button', exact('Statistiche')).click();
			const chart = page.getByRole('img', { name: /Andamento/ });
			await chart.waitFor();
			for (const count of [7, 30, 180, 365]) {
				await page.getByRole('button', exact(count + ' g')).click();
				await page.waitForFunction((count) => document.querySelector('.nutrition-chart')?.children.length === count, count);
				assert.equal(await chart.locator('[data-chart-point="known"]').count(), 2);
				assert.equal(await chart.locator('[data-chart-point="unknown"]').count(), count - 2);
				for (const width of widths) {
					await page.setViewportSize({ width, height: 900 });
					const m = await chart.evaluate((e) => {
						const r = e.getBoundingClientRect(),
							panel = e.closest('.panel'),
							p = panel.getBoundingClientRect(),
							pc = getComputedStyle(panel);
						const left = p.left + parseFloat(pc.paddingLeft) + parseFloat(pc.borderLeftWidth),
							right = p.right - parseFloat(pc.paddingRight) - parseFloat(pc.borderRightWidth);
						const boxes = [...e.children].map((c) => c.getBoundingClientRect());
						const known = [...e.querySelectorAll('[data-chart-point="known"]')].map((c) => ({
							title: c.title,
							w: c.getBoundingClientRect().width,
							h: c.firstElementChild.getBoundingClientRect().height,
						}));
						return {
							pageOverflow: document.documentElement.scrollWidth - innerWidth,
							chartWidth: r.width,
							chartHeight: r.height,
							contentWidth: right - left,
							leftOverflow: left - r.left,
							rightOverflow: r.right - right,
							firstOverflow: r.left - boxes[0].left,
							lastOverflow: boxes.at(-1).right - r.right,
							minBarWidth: Math.min(...boxes.map((b) => b.width)),
							known,
						};
					});
					const problem =
						m.pageOverflow > 1 ||
						m.leftOverflow > 1 ||
						m.rightOverflow > 1 ||
						m.firstOverflow > 1 ||
						m.lastOverflow > 1 ||
						m.minBarWidth <= 0 ||
						m.chartHeight < 100 ||
						m.chartHeight > 180 ||
						m.known.some((x) => x.w <= 0 || x.h <= 0);
					if (problem) failures.push({ kind, count, width, ...m });
					assert.equal(m.known.length, 2);
					assert.match(m.known.at(-1).title, /: 0/);
				}
			}
		}
		console.log('CHART_CONTAINMENT', JSON.stringify({ failureCount: failures.length, examples: failures.slice(0, 5) }));
		assert.deepEqual(failures, []);
	} finally {
		await browser?.close();
		await app.close();
	}
});
