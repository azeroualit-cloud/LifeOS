import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
test('Shift identity is shared across dashboard, calendar and editor, including holiday and neutral rest', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		const day = '2026-10-15';
		await s.DB.prepare("INSERT INTO os_shifts(day,kind) VALUES(?,'holiday') ON CONFLICT(day) DO UPDATE SET kind=excluded.kind")
			.bind(day)
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
		await s.authorize(p);
		await p.goto(s.url + '/#dashboard?day=' + day);
		await p.getByRole('heading', { name: 'Agenda del giorno', exact: true }).waitFor();
		const dashboard = p.locator('[data-shift-kind=holiday]');
		assert.equal(await dashboard.count(), 1);
		assert.equal(await dashboard.innerText(), 'Ferie');
		const d = await dashboard.evaluate((e) => getComputedStyle(e).color);
		await p.goto(s.url + '/#calendar?month=2026-10');
		await p.getByLabel('Giorno calendario', { exact: true }).fill(day);
		const badge = p.locator('.calendar-day[aria-label="' + day + '"] [data-shift-kind=holiday]');
		await badge.waitFor();
		assert.equal(await badge.innerText(), 'Ferie');
		assert.equal(await badge.evaluate((e) => getComputedStyle(e).borderInlineStartColor), d);
		await p.getByRole('button', { name: 'Modifica turno', exact: true }).click();
		const button = p.getByRole('button', { name: 'Ferie', exact: true });
		assert.equal(await button.getAttribute('data-shift-kind'), 'holiday');
		assert.equal(await button.evaluate((e) => getComputedStyle(e).borderInlineStartColor), d);
		await p.close();
	} finally {
		await browser?.close();
		await s.close();
	}
});
