import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedMovements, longDescription } from '../../backend/finance-catalog/tests/movements-layout-fixture.mjs';

test('Wide movement register uses available row width without hiding actions or moving amounts off the first line', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		await seedMovements(s.DB);
		await s.DB.prepare('UPDATE movements SET amount=-1234567.89 WHERE source_row=552').run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		for (const width of [375, 1440, 1920]) {
			const p = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
			await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
			await s.authorize(p);
			await p.goto(s.url + '/#movements');
			const row = p.locator('.movement-list li').filter({ hasText: longDescription });
			await row.waitFor();
			const g = await row.evaluate((e) => {
				const box = (x) => {
					const r = x.getBoundingClientRect();
					return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
				};
				return {
					row: box(e),
					data: box(e.firstElementChild),
					amount: box(e.querySelector('.number')),
					actions: box(e.querySelector('.actions')),
					buttons: [...e.querySelectorAll('button')].map(box),
					overflow: e.scrollWidth > e.clientWidth,
				};
			});
			assert.equal(g.overflow, false);
			assert.equal(g.buttons.length, 3);
			assert.ok(g.buttons.every((b) => b.w >= 44 && b.h >= 44));
			assert.ok(Math.abs(g.amount.y - g.data.y) < 2.5 && Math.abs(g.amount.right - g.row.right) < 1);
			if (width >= 1440) {
				assert.ok(
					g.data.right <= g.actions.x && g.actions.right <= g.amount.x && Math.abs(g.actions.y - g.data.y) < 1,
					`Wide register still wastes an action row: ${JSON.stringify(g)}`,
				);
				const short = p.locator('.movement-list li').filter({ hasText: 'Fixture 551' });
				const shortButtons = await short.getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().x));
				assert.ok(g.buttons.every((b, i) => Math.abs(b.x - shortButtons[i]) < 1), 'Actions of comparable rows must share the same rails despite amount width');
			} else assert.ok(g.actions.y >= g.data.bottom);
			await p.close();
		}
	} finally {
		await browser?.close();
		await s.close();
	}
});
