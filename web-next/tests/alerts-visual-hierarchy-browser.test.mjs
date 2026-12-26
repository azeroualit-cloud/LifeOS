import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const rect = async (locator) =>
	locator.evaluate((e) => {
		const r = e.getBoundingClientRect();
		return {
			x: r.x,
			y: r.y,
			right: r.right,
			bottom: r.bottom,
			w: r.width,
			h: r.height,
			clipped: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
		};
	});
test('Alerts keep related controls together on narrow cards and preserve the simulation data boundary', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		const before = (await s.DB.prepare("SELECT * FROM web_settings WHERE key IN ('alerts-rule-drafts-v1','alerts') ORDER BY key").all()).results;
		const logBefore = (await s.DB.prepare('SELECT * FROM web_alert_log').all()).results;
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		for (const width of [320, 375, 1440]) {
			const p = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
			await s.authorize(p);
			await p.goto(s.url + '/#alerts');
			const create = p.getByRole('button', { name: 'Nuova regola', exact: true });
			await create.and(p.locator('button:enabled')).waitFor();
			const toggle = p.getByRole('button', { name: /^(Attiva|Disattiva) riepilogo settimanale$/ });
			const a = await rect(create),
				b = await rect(toggle);
			assert.ok(a.w >= 44 && a.h >= 44 && b.w >= 44 && b.h >= 44 && !a.clipped && !b.clipped);
			assert.ok(
				Math.abs(a.y - b.y) < 1 && a.right <= b.x,
				`Rules' related actions spill onto separate rows: ${JSON.stringify({ width, a, b })}`,
			);
			const threshold = p.getByLabel('Soglia', { exact: true }),
				sample = p.getByLabel('Valore di prova', { exact: true });
			const t = await rect(threshold),
				v = await rect(sample);
			assert.ok(
				t.w >= 44 && t.h >= 44 && v.w >= 44 && v.h >= 44 && Math.abs(t.y - v.y) < 1 && t.right <= v.x,
				`Paired numeric fields do not share a row: ${JSON.stringify({ width, t, v })}`,
			);
			if (width >= 1440) {
				const n = await rect(p.getByLabel('Nome bozza', { exact: true })),
					o = await rect(p.getByLabel('Combinazione', { exact: true }));
				assert.ok(Math.abs(n.y - o.y) < 1 && n.right <= o.x);
			}
			await p.getByLabel('Nome bozza', { exact: true }).fill('Simulazione sintetica');
			await p.getByLabel('Variabile', { exact: true }).selectOption('magnesium');
			await threshold.fill('20');
			await sample.fill('99');
			await p.getByRole('button', { name: 'Verifica regola', exact: true }).click();
			await p.getByText('La condizione scatta', { exact: true }).waitFor();
			assert.equal(await threshold.inputValue(), '20');
			assert.equal(await sample.inputValue(), '99');
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			await p.close();
		}
		assert.deepEqual(
			(await s.DB.prepare("SELECT * FROM web_settings WHERE key IN ('alerts-rule-drafts-v1','alerts') ORDER BY key").all()).results,
			before,
		);
		assert.deepEqual((await s.DB.prepare('SELECT * FROM web_alert_log').all()).results, logBefore);
	} finally {
		await browser?.close();
		await s.close();
	}
});
