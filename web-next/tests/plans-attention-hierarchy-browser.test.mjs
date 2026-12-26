import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedPlans, names } from '../../backend/finance-catalog/tests/plans-layout-fixture.mjs';

test('Plans put unfinished payments before ordinary plan actions without hiding history or changing amounts', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		await seedPlans(s.DB);
		const original = await s.DB.prepare('SELECT * FROM finance_plans_v2_state WHERE id=1').first();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		for (const width of [320, 375, 1440]) {
			const p = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
			await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
			await s.authorize(p);
			await p.goto(s.url + '/#plans');
			const card = p.locator('.panel').filter({ has: p.getByRole('heading', { name: names[0], exact: true }) });
			const resume = card.getByRole('button', { name: 'Completa registrazione', exact: true });
			await resume.waitFor();
			const remove = card.getByRole('button', { name: 'Completa eliminazione', exact: true });
			await remove.waitFor();
			const pay = card.getByRole('button', { name: 'Registra pagamento', exact: true });
			await pay.waitFor();
			const hist = card.getByText('Pagamento registrato', { exact: true });
			await hist.waitFor();
			const y = async (locator) => (await locator.boundingBox()).y;
			assert.ok(
				(await y(resume)) < (await y(pay)) && (await y(remove)) < (await y(pay)),
				'Unfinished recovery must precede routine payment actions',
			);
			assert.ok((await y(hist)) > (await y(pay)), 'Posted history is secondary');
			assert.equal(await card.getByText('Pagamento da verificare', { exact: true }).count(), 2);
			assert.equal(await card.getByRole('button', { name: 'Elimina pagamento', exact: true }).count(), 3);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			await p.close();
		}
		assert.deepEqual(await s.DB.prepare('SELECT * FROM finance_plans_v2_state WHERE id=1').first(), original);
	} finally {
		await browser?.close();
		await s.close();
	}
});
