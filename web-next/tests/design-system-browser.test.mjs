import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
test('expanded controls use shared 44px geometry, contrast and per-digit spring motion across themes', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await s.authorize(page);await page.goto(s.url);
		const fails = [];
		for (const colorScheme of ['light', 'dark']) {
			await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
			await page.evaluate(() => (location.hash = 'bloom'));
			await page.getByRole('heading', { name: 'Bloom', exact: true }).waitFor();
			await page.getByRole('button', { name: 'Nota esempio', exact: true }).click();
			await page.getByText('Dettagli della nota', { exact: true }).click();
			await page.getByLabel('Personale', { exact: true }).waitFor();
			const result = await page.evaluate(() => {
				const shown = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
				const rgb = (s) =>
					s
						.match(/[\d.]+/g)
						?.slice(0, 3)
						.map(Number) ?? [];
				const lum = (a) =>
					a
						.map((v) => v / 255)
						.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
						.reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
				const ratio = (a, b) => {
					const x = lum(rgb(a)),
						y = lum(rgb(b));
					return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
				};
				const buttons = [...document.querySelectorAll('main .button')].filter((e) => shown(e) && !e.disabled);
				return {
					small: [...document.querySelectorAll('main label:has(input[type=checkbox]),main summary')]
						.filter(shown)
						.filter((e) => e.getBoundingClientRect().height < 43.9)
						.map((e) => [e.textContent?.trim().slice(0, 30), e.getBoundingClientRect().height]),
					low: buttons
						.filter((e) => {
							const style = getComputedStyle(e);
							return ratio(style.color, style.backgroundColor) < 4.5;
						})
						.map((e) => e.textContent?.trim()),
					radii: [...new Set(buttons.filter((e) => e.classList.contains('button--primary')).map((e) => getComputedStyle(e).borderRadius))],
				};
			});
			if (result.small.length || result.low.length || result.radii.length > 1) fails.push({ colorScheme, ...result });
			await page.getByRole('button', { name: 'Torna alla lista', exact: true }).click();
		}
		assert.deepEqual(fails, []);
	} finally {
		await browser?.close();
		await s.close();
	}
});
test('Desk checkbox targets are at least 44 CSS pixels on narrow display', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		await s.DB.prepare("UPDATE movements SET description='Fuel fixture' WHERE source_row=1").run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await s.authorize(page);await page.goto(s.url + '/#movements');
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		await page.getByRole('button', { name: 'Riclassifica spese', exact: true }).click();
		const check = page.getByLabel('Seleziona movimento Fuel fixture', { exact: true });
		await check.waitFor();
		const bounds = await check.evaluate((e) => e.closest('label').getBoundingClientRect().height);
		assert.ok(bounds >= 43.9, `Checkbox label height ${bounds}`);
	} finally {
		await browser?.close();
		await s.close();
	}
});
test('odometer rolls only changed digit using the shared spring, and reduced motion disables it', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		const { romeDay } = await import('../../backend/common/civil-date.mjs'),
			day = romeDay();
		await s.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)')
			.bind('00000000-0000-4000-8000-000000000910', day, day + 'T12:00:00Z', 'Number', 120, 0, 1, '{}')
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 }, reducedMotion: 'no-preference' });
		page.setDefaultTimeout(5000);
		await s.authorize(page);await page.goto(s.url + '/#dashboard');
		const metric = page.locator('[data-dashboard-metric="calories"]');
		await metric.locator('[aria-label="120 kcal"]').waitFor();
		await s.DB.prepare("UPDATE web_food_diary SET kcal=121 WHERE name='Number'").run();
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await metric.locator('[aria-label="121 kcal"]').waitFor();
		assert.equal(await metric.locator('.digit--rolling').count(), 1);
		const next = metric.locator('.digit--rolling .digit-next');
		assert.match(await next.evaluate((e) => getComputedStyle(e).animationTimingFunction), /^linear\(/);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		assert.equal(await next.evaluate((e) => getComputedStyle(e).animationName), 'none');
	} finally {
		await browser?.close();
		await s.close();
	}
});
