import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

for (const engine of [chromium, webkit])
	test(engine.name() + ' field rows use available mobile space without clipping', async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
			const page = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
			await stage.authorize(page);
			page.setDefaultTimeout(5000);
			const failures = [];
			for (const id of ['dashboard', 'calendar', 'plans', 'overview', 'bloom']) {
				await page.goto(stage.url + '/#' + id);
				const selector = id === 'bloom' ? '.bloom-collections' : '.page-header > .actions';
				await page.locator(selector).first().waitFor();
				for (const width of [320, 375, 430]) {
					await page.setViewportSize({ width, height: 900 });
					const issues = await page
						.locator(selector)
						.first()
						.evaluate((el) => {
							const rect = (n) => n.getBoundingClientRect();
							const root = rect(el);
							const errors = [];
							if (el.matches('.bloom-collections')) {
								const f = rect(el.querySelector('select')),
									b = rect(el.querySelector('button'));
								if (b.top >= f.bottom && b.top - f.bottom < 6) errors.push('field touches button');
							} else {
								const items = [...el.querySelectorAll(':scope > label,:scope > button')].map(rect);
								for (const field of el.querySelectorAll(':scope > label > input:is([type=date],[type=month])')) {
									const box = rect(field);
									const row = items.filter((x) => Math.abs(x.bottom - box.bottom) < 2);
									if (root.right - Math.max(...row.map((x) => x.right)) > 2) errors.push('unused row width');
								}
							}
							return errors;
						});
					if (issues.length) failures.push({ id, width, issues });
				}
			}
			assert.deepEqual(failures, []);
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
