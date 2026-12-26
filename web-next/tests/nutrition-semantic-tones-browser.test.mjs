import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedNutritionPins, day } from '../../backend/finance-catalog/tests/nutrition-pins-fixture.mjs';
test('Nutrition flags recorded partial data without treating zero or unrecorded nutrients as danger', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		await seedNutritionPins(s.DB);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
		await s.authorize(p);
		await p.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
		await p.goto(s.url + '/#nutrition');
		await p.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
		const k1 = p.locator('[data-nutrient-row=vitaminK1]');
		await k1.getByText(/stima.*parziale/).waitFor();
		const partial = k1.locator('[data-state-tone=attention]');
		assert.equal(await partial.count(), 1);
		assert.match(await partial.innerText(), /parziale/);
		const d = p.locator('[data-nutrient-row=vitaminD]'),
			z = p.locator('[data-nutrient-row=zinc]');
		assert.match(await d.innerText(), /Non registrato/);
		assert.match(await z.innerText(), /0%/);
		assert.equal(await d.locator('[data-state-tone]').count(), 0);
		assert.equal(await z.locator('[data-value-tone=negative]').count(), 0);
		await p.close();
	} finally {
		await browser?.close();
		await s.close();
	}
});
