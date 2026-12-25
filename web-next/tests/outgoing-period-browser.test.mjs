import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('An outgoing dashboard date event cannot cancel navigation to Finance', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome' });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		await page.goto(app.url + '#dashboard?day=2026-10-01');
		const hash = await page.getByLabel('Giorno', { exact: true }).evaluate(input => {
			// Both actions run before the browser delivers hashchange.
			document.querySelector('nav a[href="#overview"]').click();
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '2026-10-02');
			input.dispatchEvent(new Event('input', { bubbles: true }));
			return location.hash;
		});
		assert.equal(hash, '#overview');
		await page.getByRole('heading', { name: 'Patrimonio e flussi' }).waitFor();
	} finally {
		await browser?.close();
		await app.close();
	}
});
