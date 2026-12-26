import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
test('Health summary rolls only changed digits for the same indicator, never animates missing data', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		const day = '2026-10-15';
		await s.DB.prepare('INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES(?,?,?,?,?,?,?)')
			.bind('motion-weight', 'HKQuantityTypeIdentifierBodyMass', day + 'T10:00:00Z', day + 'T10:00:00Z', day, 80.1, 'kg')
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'no-preference' });
		await p.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
		await s.authorize(p);
		await p.goto(s.url + '/#stats');
		const metric = p.locator('.metric').filter({ hasText: 'Ultimo osservato' });
		await metric.waitFor();
		assert.equal(await metric.locator('.odometer').count(), 1);
		await metric.getByLabel('80,1 kg', { exact: true }).waitFor();
		await s.DB.prepare("UPDATE web_health_samples SET value=80.2 WHERE uuid='motion-weight'").run();
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await metric.getByLabel('80,2 kg', { exact: true }).waitFor();
		assert.equal(await metric.locator('.digit--rolling').count(), 1);
		await p.emulateMedia({ reducedMotion: 'reduce' });
		assert.equal(
			await metric
				.locator('.digit-next')
				.first()
				.evaluate((e) => getComputedStyle(e).animationName),
			'none',
		);
		await p.getByLabel('Indicatore', { exact: true }).selectOption('protein');
		await p.getByText('Nessuna osservazione per Proteine nel periodo selezionato.', { exact: true }).waitFor();
		assert.equal(await metric.locator('.odometer').count(), 0);
		await p.close();
	} finally {
		await browser?.close();
		await s.close();
	}
});
