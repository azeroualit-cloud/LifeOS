import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const day = '2026-10-15';
const insert =
	'INSERT INTO web_food_diary(id,day,at,name,grams,kcal,protein,carbs,fat,fibre,revision,modified,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)';
async function seed(db) {
	const rows = [
		['Pollo prova', 150, 200, 30, 0, 9, 0, {}],
		['Yogurt prova', 100, 70, 10, 5, 0, null, {}],
		['Magnesio prova', null, 0, 0, 0, 0, null, { supplementQuantity: 2, supplementUnit: 'capsule', nutritionNotDeclared: true }],
	];
	for (const [i, row] of rows.entries()) {
		const [name, grams, kcal, protein, carbs, fat, fibre, app] = row;
		await db
			.prepare(insert)
			.bind(
				`00000000-0000-4000-8000-00000000070${i + 1}`,
				day,
				day + 'T12:00:00Z',
				name,
				grams,
				kcal,
				protein,
				carbs,
				fat,
				fibre,
				1,
				1,
				JSON.stringify(app),
			)
			.run();
	}
}
for (const [engine, width, colorScheme] of [
	['chromium', 320, 'light'],
	['chromium', 1440, 'light'],
	['webkit', 375, 'dark'],
])
	test(`Macro drilldown at ${width}px (${engine}) uses selected-day authoritative diary only, including unknowns`, async () => {
		const s = await startAuthenticatedStage();
		let browser;
		try {
			await seed(s.DB);
			browser = await (engine === 'webkit' ? webkit.launch({ headless: true }) : chromium.launch({ channel: 'chrome', headless: true }));
			const p = await browser.newPage({ viewport: { width, height: 820 }, reducedMotion: 'reduce', colorScheme });
			p.setDefaultTimeout(5000);
			await s.authorize(p);
			await p.clock.setFixedTime(new Date(day + 'T14:00:00Z'));
			const writes = [],
				reads = [];
			p.on('request', (r) => {
				if (r.url().includes('/api/v2/')) (r.method() === 'POST' ? writes : reads).push(r.url());
			});
			await p.goto(s.url + '/#nutrition');
			const trigger = p.getByRole('button', { name: /^Proteine\b/ });
			await trigger.waitFor();
			assert.match(await trigger.getAttribute('title'), /Dettaglio Proteine/);
			await p.getByText('Pollo prova', { exact: true }).waitFor();
			const box = await trigger.boundingBox();
			assert.ok(box.width >= 44 && box.height >= 44);
			await trigger.press('Enter');
			const d = p.getByRole('dialog', { name: 'Fonti di Proteine' });
			await d.waitFor();
			assert.match(await d.locator('[data-macro-total]').innerText(), /40\s*g/);
			assert.deepEqual(
				await d.locator('[data-macro-contributor]').evaluateAll((els) =>
					els.map((e) => ({
						name: e.querySelector('[data-food-name]').textContent,
						pct: e.querySelector('[data-macro-share]').textContent,
					})),
				),
				[
					{ name: 'Pollo prova', pct: '75%' },
					{ name: 'Yogurt prova', pct: '25%' },
				],
			);
			assert.match(await d.locator('[data-macro-unknown]').innerText(), /Magnesio prova/);
			assert.equal(await d.evaluate((e) => e.scrollWidth <= e.clientWidth), true);
			await p.keyboard.press('Escape');
			await d.waitFor({ state: 'hidden' });
			assert.equal(await trigger.evaluate((e) => document.activeElement === e), true);
			await p.getByRole('button', { name: /^Fibre\b/ }).click();
			const fibre = p.getByRole('dialog', { name: 'Fonti di Fibre' });
			await fibre.waitFor();
			assert.match(await fibre.innerText(), /parziale/i);
			assert.match(await fibre.locator('[data-macro-unknown]').innerText(), /Yogurt prova/);
			assert.equal(await fibre.locator('[data-macro-share]').count(), 0);
			await fibre.getByRole('button', { name: 'Chiudi dettaglio' }).click();
			await fibre.waitFor({ state: 'hidden' });
			await trigger.click();
			await d.waitFor();
			await p.keyboard.press('Escape');
			await p.getByLabel('Giorno', { exact: true }).fill('2026-10-14');
			await p.getByText('Nessuna voce registrata.', { exact: true }).first().waitFor();
			await trigger.click();
			await d.waitFor();
			assert.equal(await d.locator('[data-macro-contributor]').count(), 0);
			assert.doesNotMatch(await d.innerText(), /Pollo prova|Yogurt prova|Magnesio prova/);
			assert.equal(writes.length, 0);
			assert.equal(reads.filter((r) => r.includes('/api/v2/nutrition/day')).length, 2);
			assert.equal((await s.DB.prepare('SELECT COUNT(*) n FROM web_food_diary').first()).n, 3);
		} finally {
			await browser?.close();
			await s.close();
		}
	});

test('Inconsistent but well-formed day total does not invent a percentage; route change removes detail', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		await seed(s.DB);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 820 }, reducedMotion: 'reduce' });
		p.setDefaultTimeout(5000);
		await s.authorize(p);
		await p.clock.setFixedTime(new Date(day + 'T14:00:00Z'));
		await p.route('**/api/v2/nutrition/day?**', async (r) => {
			const response = await r.fetch();
			const body = await response.json();
			if (body.day === day) body.macros.protein.amount = 99;
			await r.fulfill({ response, json: body });
		});
		await p.goto(s.url + '/#nutrition');
		await p.getByRole('button', { name: /^Proteine\b/ }).click();
		const detail = p.getByRole('dialog', { name: 'Fonti di Proteine' });
		await detail.waitFor();
		assert.match(await detail.locator('[data-macro-total]').innerText(), /99\s*g/);
		assert.match(await detail.innerText(), /Quote non disponibili/);
		assert.equal(await detail.locator('[data-macro-share]').count(), 0);
		assert.equal(await detail.locator('[data-macro-contributor]').count(), 2);
		await p.evaluate(() => (location.hash = 'nutrition?day=2026-10-14'));
		await detail.waitFor({ state: 'hidden' });
		await p.getByText('Nessuna voce registrata.', { exact: true }).first().waitFor();
		await p.getByRole('button', { name: /^Proteine\b/ }).click();
		await detail.waitFor();
		assert.match(await detail.locator('[data-macro-total]').innerText(), /0\s*g/);
		assert.equal(await detail.locator('[data-macro-contributor]').count(), 0);
	} finally {
		await browser?.close();
		await s.close();
	}
});
