import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const month = '2027-01';
async function seed(stage) {
	await stage.DB.batch([
		stage.DB.prepare(
			"INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES('Meeting late','2027-01-05','16:00','17:00','Synthetic room','')",
		),
		stage.DB.prepare(
			"INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES('Meeting early','2027-01-05','08:00','09:00','Synthetic room','')",
		),
		stage.DB.prepare(
			"INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES('Meeting later day','2027-01-20','11:00','12:00','Synthetic room','')",
		),
		stage.DB.prepare(
			"INSERT INTO os_shifts(day,kind) VALUES('2027-01-03','morning'),('2027-01-05','afternoon'),('2027-01-12','night'),('2027-01-15','rest')",
		),
	]);
}
const visibleDays = (p) => p.locator('.calendar-day:visible').evaluateAll((es) => es.map((e) => e.getAttribute('aria-label')));
const input = (p) => p.getByLabel('Giorno calendario', { exact: true });
async function choose(p, date) {
	await input(p).fill(date);
	assert.equal(await input(p).inputValue(), date);
	await p.locator(`.calendar-day[aria-label="${date}"]`).waitFor();
}
async function keyboardWalk(p) {
	await p.locator('main h1').focus();
	const ids = [];
	for (let i = 0; i < 35; i++) {
		await p.keyboard.press('Tab');
		const r = await p.evaluate(async () => {
			await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
			const e = document.activeElement,
				n = document.querySelector('.navigation'),
				a = e.getBoundingClientRect(),
				b = n.getBoundingClientRect();
			return {
				main: !!e.closest('main'),
				id: e.getAttribute('aria-label') || e.textContent?.trim().slice(0, 40) || e.type,
				overlap: getComputedStyle(n).position === 'fixed' && a.y < b.bottom && a.bottom > b.y && a.x < b.right && a.right > b.x,
			};
		});
		if (!r.main) break;
		assert.equal(r.overlap, false, JSON.stringify(r));
		ids.push(r.id);
	}
	assert.ok(ids.includes('Apri incontro Meeting early'));
	assert.ok(ids.includes('Apri incontro Meeting late'));
	assert.ok(ids.indexOf('Apri incontro Meeting early') < ids.indexOf('Apri incontro Meeting late'));
	assert.ok(ids.includes('Nuovo incontro'));
}
for (const colorScheme of ['dark', 'light'])
	test(`ordinary calendar day prototype reaches empty dates, chronological events and prefilled add (${colorScheme})`, async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			await seed(stage);
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			for (const width of [320, 375]) {
				const p = await browser.newPage({
					viewport: { width, height: 812 },
					colorScheme,
					timezoneId: colorScheme === 'dark' ? 'America/Los_Angeles' : 'Pacific/Auckland',
					reducedMotion: 'reduce',
				});
				p.setDefaultTimeout(5000);
				await stage.authorize(p);
				await p.goto(stage.url + `/#calendar?month=${month}`);
				await input(p).waitFor();
				assert.equal(await input(p).getAttribute('min'), '2027-01-01');
				assert.equal(await input(p).getAttribute('max'), '2027-01-31');
				const strip = p.getByRole('group', { name: 'Giorni vicini' });
				await choose(p, '2027-01-31');
				await strip.getByRole('button').nth(3).click();
				assert.equal(await input(p).inputValue(), '2027-01-30');
				assert.deepEqual(await visibleDays(p), ['2027-01-30']);
				assert.equal(await strip.locator('[aria-pressed=true]').count(), 1);
				await choose(p, '2027-01-04');
				await p.getByText('Nessun incontro ordinario o turno in questo giorno.', { exact: true }).waitFor();
				assert.deepEqual(await visibleDays(p), ['2027-01-04']);
				await input(p).fill('2027-02-01');
				assert.equal(await input(p).inputValue(), '2027-01-04', 'out-of-month date cannot retarget selected day');
				await p.getByRole('button', { name: 'Nuovo incontro', exact: true }).click();
				assert.equal(await p.getByLabel('Data incontro', { exact: true }).inputValue(), '2027-01-04');
				await p.getByRole('button', { name: 'Annulla', exact: true }).click();
				await choose(p, '2027-01-05');
				assert.deepEqual(await p.locator('.event-title').allTextContents(), ['Meeting early', 'Meeting late']);
				assert.equal(await p.getByText('Pomeriggio', { exact: true }).count(), 1);
				assert.deepEqual(await visibleDays(p), ['2027-01-05']);
				assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
				await keyboardWalk(p);
				await p.getByRole('button', { name: 'Nuovo incontro', exact: true }).click();
				await p.getByLabel('Titolo', { exact: true }).waitFor();
				assert.equal(await p.locator('form input[type=date]').first().inputValue(), '2027-01-05');
				await p.getByRole('button', { name: 'Annulla', exact: true }).click();
				await p.getByRole('button', { name: 'Agenda del mese', exact: true }).click();
				assert.deepEqual(await visibleDays(p), ['2027-01-03', '2027-01-05', '2027-01-12', '2027-01-15', '2027-01-20']);
				assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
				await p.getByRole('button', { name: 'Vista giorno', exact: true }).click();
				assert.equal(await input(p).inputValue(), '2027-01-05');
				await p.getByLabel('Mese', { exact: true }).fill('2027-02');
				assert.equal(await input(p).inputValue(), '2027-02-01');
				assert.equal(await input(p).getAttribute('max'), '2027-02-28');
				await choose(p, '2027-02-28');
				await p.getByText('Nessun incontro ordinario o turno in questo giorno.', { exact: true }).waitFor();
				assert.deepEqual(await visibleDays(p), ['2027-02-28']);
				assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
				for (const [month, day, last] of [
					['2024-02', '2024-02-29', '2024-02-29'],
					['2026-03', '2026-03-29', '2026-03-31'],
					['2026-10', '2026-10-25', '2026-10-31'],
				]) {
					await p.getByLabel('Mese', { exact: true }).fill(month);
					assert.equal(await input(p).getAttribute('max'), last);
					await choose(p, day);
					assert.deepEqual(await visibleDays(p), [day]);
				}
				await p.close();
			}
			for (const width of [1440, 1792]) {
				const p = await browser.newPage({ viewport: { width, height: 950 }, colorScheme });
				await stage.authorize(p);
				await p.goto(stage.url + `/#calendar?month=${month}`);
				await p.getByRole('heading', { name: 'Mese selezionato', exact: true }).waitFor();
				assert.equal(await input(p).count(), 0);
				assert.equal((await visibleDays(p)).length, 31);
				assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
				await p.close();
			}
		} finally {
			await browser?.close();
			await stage.close();
		}
	});

test('ordinary Calendar unavailable response is not empty and retry restores the exact selected day', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
		await stage.authorize(p);
		let fail = true;
		await p.route('**/api/v2/activities?month=2027-02', async (r) => {
			if (fail) await r.fulfill({ status: 503, body: 'Synthetic ordinary provider unavailable' });
			else await r.continue();
		});
		await p.goto(stage.url + '/#calendar?month=2027-02');
		await p.getByRole('alert').filter({ hasText: 'Dati non disponibili' }).waitFor();
		assert.equal(await p.getByText('Nessun incontro ordinario o turno in questo giorno.', { exact: true }).count(), 0);
		assert.equal(await p.getByText('Nessun incontro o turno nel mese.', { exact: true }).count(), 0);
		assert.equal(await p.getByRole('button', { name: 'Nuovo incontro', exact: true }).isEnabled(), false);
		fail = false;
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await choose(p, '2027-02-12');
		await p.getByText('Nessun incontro ordinario o turno in questo giorno.', { exact: true }).waitFor();
		await p.getByRole('button', { name: 'Nuovo incontro', exact: true }).click();
		assert.equal(await p.getByLabel('Data incontro', { exact: true }).inputValue(), '2027-02-12');
		await p.getByLabel('Titolo', { exact: true }).fill('Synthetic selected day');
		await p.getByRole('button', { name: 'Salva attività', exact: true }).click();
		await p.getByRole('button', { name: 'Apri incontro Synthetic selected day', exact: true }).waitFor();
		assert.equal((await stage.DB.prepare("SELECT day FROM os_events WHERE title='Synthetic selected day'").first()).day, '2027-02-12');
	} finally {
		await browser?.close();
		await stage.close();
	}
});
