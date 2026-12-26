import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

test('Health charts use compact honest single-observation presentation and retain every known/unknown day', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		for (const [id, type, day, amount, unit] of [
			['weight-one', 'BodyMass', '2026-10-15', 80.25, 'kg'],
			['steps-zero', 'StepCount', '2026-10-15', 0, 'count'],
			['steps-known', 'StepCount', '2026-10-14', 12000, 'count'],
		])
			await s.DB.prepare('INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES(?,?,?,?,?,?,?)')
				.bind(id, 'HKQuantityTypeIdentifier' + type, day + 'T10:00:00Z', day + 'T10:00:00Z', day, amount, unit)
				.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
		await s.authorize(p);
		await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
		await p.goto(s.url + '/#stats');
		const chart = p.getByRole('img', { name: 'Andamento Peso', exact: true });
		await chart.waitFor();
		assert.equal(await chart.locator('[data-chart-point=known]').count(), 1);
		assert.equal(await chart.locator('[data-chart-point=unknown]').count(), 29);
		const single = await chart.boundingBox();
		assert.ok(single.height < 100, `Single sample wastes full-height trend area: ${single.height}`);
		await p.getByText('Una sola osservazione: andamento non valutabile.', { exact: true }).waitFor();
		await p.getByLabel('Indicatore', { exact: true }).selectOption('steps');
		const two = p.getByRole('img', { name: 'Andamento Passi', exact: true });
		await two.waitFor();
		assert.equal(await two.locator('[data-chart-point=known]').count(), 2);
		assert.equal(await two.locator('[data-chart-point=unknown]').count(), 28);
		assert.ok((await two.boundingBox()).height >= 100);
		assert.equal(await p.getByText('Una sola osservazione: andamento non valutabile.', { exact: true }).count(), 0);
		const settings = p.getByText('Personalizza vista', { exact: true });
		assert.ok((await settings.boundingBox()).y > (await two.boundingBox()).y);
		await p.close();
	} finally {
		await browser?.close();
		await s.close();
	}
});
