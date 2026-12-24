import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('mobile supplement stacks create, record and recover lost response without duplicates', async () => {
	const app = await startLocal();
	let browser;
	try {
		for (const [id, name, micro] of [
			['stack-mg', 'Magnesio prova', { magnesium: 3500 }],
			['stack-k', 'Potassio prova', { potassium: 10500 }],
		]) {
			await app.DB.prepare(
				"INSERT INTO web_foods(id,name,family,basis,not_declared,micro,updated_at) VALUES(?,?,'supplement','g',1,?,'2026-12-01T12:00:00Z')",
			)
				.bind(id, name, JSON.stringify(micro))
				.run();
			await app.DB.prepare('INSERT INTO web_foods_app VALUES(?,?)')
				.bind(id, JSON.stringify({ supplementUnit: 'capsule' }))
				.run();
		}
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Nutrizione', exact: true }).click();
		await page.getByRole('button', { name: 'Stack integratori', exact: true }).click();
		await page.getByRole('button', { name: 'Nuova stack', exact: true }).click();
		await page.getByLabel('Nome stack', { exact: true }).fill('Mattina');
		await page.getByRole('button', { name: 'Aggiungi Magnesio prova', exact: true }).click();
		await page.getByLabel('Dose Magnesio prova', { exact: true }).fill('2');
		await page.getByRole('button', { name: 'Aggiungi Potassio prova', exact: true }).click();
		await page.getByLabel('Dose Potassio prova', { exact: true }).fill('1');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.getByRole('button', { name: 'Salva stack', exact: true }).click();
		await page.getByText('Mattina', { exact: true }).waitFor();
		const native = JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='supplement-stacks'").first()).doc);
		assert.equal(native.stacks[0].name, 'Mattina');
		assert.deepEqual(
			native.stacks[0].items.map((i) => i.quantity),
			[2, 1],
		);
		await page.getByLabel('Ora stack', { exact: true }).fill('09:30');
		let interrupted = false;
		await page.route('**/api/v2/nutrition/stacks/record', async (route) => {
			if (interrupted) return route.continue();
			interrupted = true;
			const reply = await route.fetch();
			assert.equal(reply.status(), 200);
			await route.abort();
		});
		await page.getByRole('button', { name: 'Registra Mattina', exact: true }).click();
		await page.getByText('Risposta non ricevuta. Riprova lo stesso salvataggio senza duplicarlo.', { exact: true }).waitFor();
		await page.reload();
		await page.getByRole('button', { name: 'Stack integratori', exact: true }).click();
		await page.getByRole('button', { name: 'Riprova stack', exact: true }).click();
		await page.getByRole('button', { name: 'Registra Mattina', exact: true }).waitFor();
		const d = (await app.DB.prepare('SELECT app FROM web_food_diary WHERE deleted=0 ORDER BY name').all()).results.map((r) =>
			JSON.parse(r.app),
		);
		assert.equal(d.length, 2);
		assert.equal(d.find((x) => x.foodID === 'stack-mg').nutrientValues.magnesium.amount, 70);
		assert.equal(d.find((x) => x.foodID === 'stack-k').nutrientValues.potassium.amount, 105);
		await page.getByRole('button', { name: 'Modifica Mattina', exact: true }).click();
		await page.getByLabel('Nome stack', { exact: true }).fill('Mattina aggiornata');
		await page.getByRole('button', { name: 'Salva stack', exact: true }).click();
		await page.getByText('Mattina aggiornata', { exact: true }).waitFor();
		assert.equal((await app.DB.prepare('SELECT count(*) n FROM web_food_diary WHERE deleted=0').first()).n, 2);
	} finally {
		await browser?.close();
		await app.close();
	}
});
test('mobile stack conflict preserves draft, and unresolved supplement is not silently skipped', async () => {
	const app = await startLocal();
	let browser;
	try {
		const old = {
			stacks: [
				{ id: 'legacy-missing', name: 'Legacy stack', items: [{ foodID: 'not-in-catalog', name: 'Missing supplement', quantity: 1 }] },
			],
		};
		await app.DB.prepare("INSERT INTO web_settings(key,doc,modified) VALUES('supplement-stacks',?,?)")
			.bind(JSON.stringify(old), 1000)
			.run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(app.url);
		await page.getByRole('link', { name: 'Nutrizione', exact: true }).click();
		await page.getByRole('button', { name: 'Stack integratori', exact: true }).click();
		await page.getByRole('button', { name: 'Registra Legacy stack', exact: true }).click();
		await page.getByText('Integratore non disponibile: Missing supplement', { exact: true }).waitFor();
		assert.equal((await app.DB.prepare('SELECT count(*) n FROM web_food_diary').first()).n, 0);
		await page.getByRole('button', { name: 'Modifica Legacy stack', exact: true }).click();
		await page.getByLabel('Nome stack', { exact: true }).fill('Mia bozza');
		const remote = { stacks: [{ ...old.stacks[0], name: 'Updated elsewhere' }] };
		await app.DB.prepare("UPDATE web_settings SET doc=?,modified=1001 WHERE key='supplement-stacks'").bind(JSON.stringify(remote)).run();
		await page.getByRole('button', { name: 'Salva stack', exact: true }).click();
		await page.getByText('La configurazione è cambiata altrove. Annulla e riapri la stack prima di modificare.', { exact: true }).waitFor();
		assert.equal(await page.getByLabel('Nome stack', { exact: true }).inputValue(), 'Mia bozza');
		assert.equal(await page.getByRole('button', { name: 'Salva stack', exact: true }).isDisabled(), true);
		await page.getByRole('button', { name: 'Annulla', exact: true }).click();
		await page.getByText('Updated elsewhere', { exact: true }).waitFor();
		assert.deepEqual(JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='supplement-stacks'").first()).doc), remote);
	} finally {
		await browser?.close();
		await app.close();
	}
});
