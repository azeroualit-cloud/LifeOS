import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedNutritionPins, day, nextDay, emptyDay } from '../../backend/finance-catalog/tests/nutrition-pins-fixture.mjs';
const endpoint = '/api/v2/settings/web-layout?page=nutrition-pins';
const panel = (p) => p.getByRole('heading', { name: 'Micronutrienti', exact: true }).locator('..');
const overview = (p) => panel(p).locator(':scope > .nutrition-nutrients > .nutrient-row');
const labels = (p) => overview(p).locator('strong:first-child').allTextContents();
async function open(p) {
	const summary = p.getByText('Personalizza micronutrienti', { exact: true });
	await summary.focus();
	await p.keyboard.press('Enter');
	assert.equal(await summary.evaluate((e) => document.activeElement === e), true);
	await p.getByLabel('Aggiungi micronutriente', { exact: true }).waitFor();
}
async function add(p, id) {
	await p.getByLabel('Aggiungi micronutriente', { exact: true }).selectOption(id);
}
async function save(p, status = 200) {
	const response = p.waitForResponse((r) => r.url().includes(endpoint) && r.request().method() === 'POST');
	await p.getByRole('button', { name: 'Salva micronutrienti', exact: true }).focus();
	await p.keyboard.press('Enter');
	assert.equal((await response).status(), status);
	if (status === 200) await p.getByText('Configurazione salvata.', { exact: true }).waitFor();
}
const expectedAuto = ['Zinco', 'Vitamina C', 'Vitamina A', 'Vitamina B1'];
async function awaitOverview(p, names) {
	await p.waitForFunction(
		(names) =>
			Array.from(document.querySelectorAll('section.panel'))
				.find((e) => e.querySelector(':scope > h2')?.textContent === 'Micronutrienti')
				?.querySelector(':scope > .nutrition-nutrients') &&
			JSON.stringify(
				Array.from(
					Array.from(document.querySelectorAll('section.panel'))
						.find((e) => e.querySelector(':scope > h2')?.textContent === 'Micronutrienti')
						.querySelectorAll(':scope > .nutrition-nutrients > .nutrient-row > div > strong'),
					(e) => e.textContent,
				),
			) === JSON.stringify(names),
		names,
	);
}
test('Nutrition pins ordered 1-4 persist, show unknown/zero/estimated exactly, preserve all30 and Auto, responsive keyboard', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		await seedNutritionPins(s.DB);
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		await p.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
		await p.goto(s.url + '/#nutrition');
		await awaitOverview(p, expectedAuto);
		await p.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
		const all = p.locator('[data-nutrient-row]'),
			before = await all.allTextContents();
		assert.equal(before.length, 30);
		await open(p);
		for (const id of ['magnesium', 'potassium', 'vitaminD', 'zinc']) await add(p, id);
		assert.equal(await p.getByLabel('Aggiungi micronutriente', { exact: true }).isDisabled(), true);
		const move = p.getByRole('button', { name: 'Sposta su Vitamina D', exact: true });
		await move.focus();
		await p.keyboard.press('Enter');
		assert.equal(await move.evaluate((e) => document.activeElement === e), true);
		await save(p);
		await awaitOverview(p, ['Magnesio', 'Vitamina D', 'Potassio', 'Zinco']);
		assert.match(await overview(p).filter({ hasText: 'Vitamina D' }).innerText(), /Non registrato/);
		assert.match(await overview(p).filter({ hasText: 'Zinco' }).innerText(), /0%/);
		assert.match(await overview(p).filter({ hasText: 'Magnesio' }).innerText(), /20%/);
		assert.match(await overview(p).filter({ hasText: 'Potassio' }).innerText(), /61%/);
		assert.deepEqual(await all.allTextContents(), before);
		await p.getByRole('button', { name: 'Rimuovi Zinco', exact: true }).focus();
		await p.keyboard.press('Enter');
		assert.equal(await p.getByLabel('Aggiungi micronutriente', { exact: true }).evaluate((e) => e === document.activeElement), true);
		await add(p, 'vitaminK1');
		await save(p);
		await awaitOverview(p, ['Magnesio', 'Vitamina D', 'Potassio', 'Vitamina K1']);
		assert.match(await overview(p).filter({ hasText: 'Vitamina K1' }).innerText(), /stima.*parziale/);
		for (const width of [320, 375, 1440, 1792]) {
			await p.setViewportSize({ width, height: 900 });
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			assert.equal(await overview(p).count(), 4);
			assert.equal(await all.count(), 30);
		}
		await p.getByText('Personalizza micronutrienti', { exact: true }).click();
		await p.reload();
		await awaitOverview(p, ['Magnesio', 'Vitamina D', 'Potassio', 'Vitamina K1']);
		await p.getByLabel('Giorno', { exact: true }).fill(nextDay);
		await p.waitForFunction(() => document.querySelector('.nutrition-nutrients')?.textContent.includes('100%'));
		await awaitOverview(p, ['Magnesio', 'Vitamina D', 'Potassio', 'Vitamina K1']);
		assert.match(await overview(p).filter({ hasText: 'Magnesio' }).innerText(), /100%/);
		assert.match(await overview(p).filter({ hasText: 'Potassio' }).innerText(), /Non registrato/);
		await p.getByLabel('Giorno', { exact: true }).fill(emptyDay);
		await p.waitForFunction(
			() =>
				Array.from(document.querySelectorAll('.nutrition-nutrients .nutrient-row')).filter((e) => e.textContent.includes('Non registrato'))
					.length >= 4,
		);
		await awaitOverview(p, ['Magnesio', 'Vitamina D', 'Potassio', 'Vitamina K1']);
		await open(p);
		await p.getByRole('button', { name: 'Ripristina automatico', exact: true }).click();
		await save(p);
		await p.getByText('Nessun dato di micronutrienti per il giorno selezionato.', { exact: true }).waitFor();
		await p.getByLabel('Giorno', { exact: true }).fill(day);
		await awaitOverview(p, expectedAuto);
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Nutrition pin stale conflict keeps local draft without overwriting, preference failure falls back and actual day race never shows old values', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		await seedNutritionPins(s.DB);
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const a = await b.newPage({ viewport: { width: 375, height: 900 } }),
			other = await b.newPage({ viewport: { width: 375, height: 900 } });
		for (const p of [a, other]) {
			p.setDefaultTimeout(7500);
			await s.authorize(p);
			await p.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
			await p.goto(s.url + '/#nutrition');
			await awaitOverview(p, expectedAuto);
			await open(p);
		}
		await add(a, 'zinc');
		await add(other, 'magnesium');
		await add(other, 'vitaminD');
		await save(other);
		await awaitOverview(other, ['Magnesio', 'Vitamina D']);
		await save(a, 409);
		await a.getByText('Preferenze modificate altrove. Scarta la bozza prima di continuare.', { exact: true }).waitFor();
		assert.equal(await a.getByRole('button', { name: 'Salva micronutrienti', exact: true }).isDisabled(), true);
		assert.equal(await a.getByRole('button', { name: 'Rimuovi Zinco', exact: true }).count(), 1);
		await a.getByRole('button', { name: 'Scarta bozza micronutrienti', exact: true }).click();
		await awaitOverview(a, ['Magnesio', 'Vitamina D']);
		const stored = (await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:nutrition-pins'").first()).doc;
		assert.deepEqual(JSON.parse(stored).ids, ['magnesium', 'vitaminD']);
		let failures = 0;
		await a.route('**/api/v2/settings/web-layout?page=nutrition-pins', async (r) => {
			if (failures++ === 0) await r.fulfill({ status: 503, body: 'Unavailable' });
			else await r.continue();
		});
		await a.reload();
		await a.getByText('Preferenze micronutrienti non disponibili: riepilogo automatico.', { exact: true }).waitFor();
		await awaitOverview(a, expectedAuto);
		await a.getByText('Personalizza micronutrienti', { exact: true }).click();
		assert.equal(await a.getByRole('button', { name: 'Salva micronutrienti', exact: true }).isDisabled(), true);
		await a.getByRole('button', { name: 'Riprova preferenze micronutrienti', exact: true }).click();
		await awaitOverview(a, ['Magnesio', 'Vitamina D']);
		let release, entered, finished;
		const gate = new Promise((r) => (release = r)),
			held = new Promise((r) => (entered = r)),
			done = new Promise((r) => (finished = r));
		await a.route('**/api/v2/nutrition/day?day=' + nextDay, async (r) => {
			try {
				const upstream = await r.fetch();
				entered();
				await gate;
				await r.fulfill({ response: upstream });
			} catch {
			} finally {
				finished();
			}
		});
		await a.getByLabel('Giorno', { exact: true }).fill(nextDay);
		await held;
		await a.getByLabel('Giorno', { exact: true }).fill(emptyDay);
		await awaitOverview(a, ['Magnesio', 'Vitamina D']);
		assert.match(await overview(a).filter({ hasText: 'Magnesio' }).innerText(), /Non registrato/);
		release();
		await done;
		assert.equal(await a.getByLabel('Giorno', { exact: true }).inputValue(), emptyDay);
		assert.match(await overview(a).filter({ hasText: 'Magnesio' }).innerText(), /Non registrato/);
		assert.equal((await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:nutrition-pins'").first()).doc, stored);
	} finally {
		await b?.close();
		await s.close();
	}
});
