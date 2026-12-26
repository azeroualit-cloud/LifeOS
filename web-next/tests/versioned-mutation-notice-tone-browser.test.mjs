import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const path = '/api/v2/alerts/settings';
const exact = (name) => ({ name, exact: true });
async function tone(p, message, value) {
	const status = p.getByRole('status').filter({ hasText: message });
	await status.waitFor();
	assert.equal(await status.getAttribute('data-state-tone'), value);
	assert.notEqual(
		await status.evaluate((e) => getComputedStyle(e).color),
		await p.locator('main h1').evaluate((e) => getComputedStyle(e).color),
	);
}
test('Versioned configuration distinguishes genuine success, rejected save and uncertain exact retry', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 900 } });
		await s.authorize(p);
		await p.goto(s.url + '/#alerts');
		const weekly = p.getByRole('button', { name: /^(Attiva|Disattiva) riepilogo settimanale$/ });
		await weekly.and(p.locator('button:enabled')).waitFor();
		const beforeLog = (await s.DB.prepare('SELECT * FROM web_alert_log').all()).results;
		const receipt = p.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === 'POST');
		await weekly.click();
		assert.equal((await receipt).status(), 200);
		await tone(p, 'Configurazione salvata.', 'positive');
		await weekly.and(p.locator('button:enabled')).waitFor();
		const saved = await s.DB.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'").first();
		const reject = (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 400, body: 'invalid' }) : r.continue());
		await p.route('**' + path, reject);
		await weekly.click();
		await tone(p, 'Regola non valida. Controlla i campi.', 'negative');
		await p.unroute('**' + path, reject);
		assert.deepEqual(await s.DB.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'").first(), saved);
		const posts = [];
		p.on('request', (r) => {
			if (r.method() === 'POST' && new URL(r.url()).pathname === path) posts.push(r.postDataJSON());
		});
		const uncertain = (r) => (r.request().method() === 'POST' ? r.abort('failed') : r.continue());
		await p.route('**' + path, uncertain);
		await weekly.click();
		await tone(p, 'Risposta non confermata. Riprova lo stesso salvataggio.', 'attention');
		assert.equal(posts.length, 1);
		await p.unroute('**' + path, uncertain);
		await p.getByRole('button', exact('Riprova salvataggio regola')).click();
		await tone(p, 'Configurazione salvata.', 'positive');
		assert.deepEqual(posts[1], posts[0]);
		assert.deepEqual((await s.DB.prepare('SELECT * FROM web_alert_log').all()).results, beforeLog);
	} finally {
		await browser?.close();
		await s.close();
	}
});
