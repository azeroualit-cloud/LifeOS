import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
const historical = '2026-10-05';
async function dashboard(page, day = historical) {
	await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
	await page.getByLabel('Giorno', { exact: true }).fill(day);
	await page.getByRole('button', { name: 'Allenamento', exact: true }).waitFor();
}
const period = (p, kind = 'Giorno') => p.getByLabel(kind, { exact: true });
async function assertPeriod(p, heading, value, kind = 'Giorno') {
	await p.getByRole('heading', { name: heading, exact: true }).waitFor();
	assert.equal(await period(p, kind).inputValue(), value);
}
test('dashboard historical links preserve source scope, authoritative nutrition value and back/forward history', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		const put = (id, day, n) =>
			stage.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)')
				.bind(id, day, day + 'T12:00:00Z', 'Synthetic ' + day, n, 1, 1, '{}')
				.run();
		await put('00000000-0000-4000-8000-000000000701', historical, 321);
		await put('00000000-0000-4000-8000-000000000702', '2026-11-05', 654);
		await stage.DB.prepare("INSERT INTO os_events(title,day,location) VALUES('Synthetic October event',?,'Synthetic room')")
			.bind(historical)
			.run();
		await stage.DB.prepare(
			"INSERT INTO os_events(title,day,location) VALUES('Synthetic November event','2026-11-05','Synthetic room')",
		).run();
		await stage.DB.batch([
			stage.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata','Synthetic salary')",
			),
			stage.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1)"),
		]);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, timezoneId: 'America/Los_Angeles' });
		await stage.authorize(page);
		await page.goto(stage.url + '/#dashboard');
		await dashboard(page);
		const calories = page.locator('[data-dashboard-metric=calories]');
		await calories.getByText('321 kcal', { exact: true }).waitFor();
		const history = await page.evaluate(() => window.history.length);
		await period(page).fill('2026-11-05');
		await calories.getByText('654 kcal', { exact: true }).waitFor();
		assert.equal(await page.evaluate(() => history.length), history);
		await period(page).fill(historical);
		await calories.getByText('321 kcal', { exact: true }).waitFor();
		await calories.click();
		await assertPeriod(page, 'Nutrizione', historical);
		await page
			.locator('[data-diary-entry]')
			.getByText('Synthetic ' + historical, { exact: true })
			.waitFor();
		assert.equal(await page.getByText('Synthetic 2026-11-05', { exact: true }).count(), 0);
		await page.goBack();
		await assertPeriod(page, 'Dashboard', historical);
		await calories.getByText('321 kcal', { exact: true }).waitFor();
		await page.goForward();
		await assertPeriod(page, 'Nutrizione', historical);
		await page.goBack();
		await calories.getByText('321 kcal', { exact: true }).waitFor();
		const budgetSource = await page.evaluate(
			async (day) => (await (await fetch('/api/v2/dashboard?day=' + day)).json()).budget,
			historical,
		);
		const budgetRead = page.waitForResponse((r) => r.url().endsWith('/api/v2/finance/budget?month=2026-10'));
		await page.locator('[data-dashboard-metric=budget]').click();
		await assertPeriod(page, 'Budget', '2026-10', 'Mese');
		const budgetResponse = await budgetRead;
		assert.equal(budgetResponse.status(), 200);
		const budget = await budgetResponse.json();
		assert.equal(budgetSource.remainingCents, 61500, 'independent 120000 - 55000 fixed - 3500 spend');
		assert.equal(budget.remainingCents, budgetSource.remainingCents);
		assert.equal(budget.complete, budgetSource.complete);
		await page.goBack();
		await assertPeriod(page, 'Dashboard', historical);
		await page.getByText('Synthetic October event', { exact: true }).waitFor();
		await page.locator('[data-dashboard-metric=events]').click();
		await assertPeriod(page, 'Calendario', '2026-10', 'Mese');
		// Dashboard promises the selected month, not an unsupported specific Calendar day.
		assert.equal(new URL(page.url()).hash, '#calendar?month=2026-10');
		await page.getByRole('button', { name: 'Agenda del mese', exact: true }).click();
		await page.getByRole('button', { name: 'Apri incontro Synthetic October event' }).waitFor();
		assert.equal(await page.getByRole('button', { name: 'Apri incontro Synthetic November event' }).count(), 0);
		await page.goBack();
		await assertPeriod(page, 'Dashboard', historical);
		await page.getByRole('link', { name: 'Apri calendario', exact: true }).click();
		await assertPeriod(page, 'Calendario', '2026-10', 'Mese');
		await page.goBack();
		await assertPeriod(page, 'Dashboard', historical);
		await page.locator('[data-dashboard-metric=tasks]').click();
		await page.getByRole('heading', { name: 'Attività', exact: true }).waitFor();
		assert.equal(new URL(page.url()).hash, '#activities');
	} finally {
		await browser?.close();
		await stage.close();
	}
});
test('typed deep links validate dates and months, retain plain hashes and legacy aliases without timezone shifts', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ timezoneId: 'Pacific/Auckland' });
		await stage.authorize(page);
		const today = romeDay();
		for (const [hash, title, value, label] of [
			['#nutrition?day=2024-02-29', 'Nutrizione', '2024-02-29', 'Giorno'],
			['#nutrition?day=2026-03-29', 'Nutrizione', '2026-03-29', 'Giorno'],
			['#nutrition?day=2026-10-25', 'Nutrizione', '2026-10-25', 'Giorno'],
			['#nutrition?day=2026-02-29', 'Nutrizione', today, 'Giorno'],
			['#nutrition?day=2026-10-25&day=2026-03-29', 'Nutrizione', today, 'Giorno'],
			['#nutrition?day=2026-10-25&foo=1', 'Nutrizione', today, 'Giorno'],
			['#nutrition', 'Nutrizione', today, 'Giorno'],
			['#budget?month=2026-13', 'Budget', today.slice(0, 7), 'Mese'],
			['#calendar?month=2026-03', 'Calendario', '2026-03', 'Mese'],
			['#today', 'Dashboard', today, 'Giorno'],
			['#dashboard?day=2024-02-29', 'Dashboard', '2024-02-29', 'Giorno'],
		]) {
			await page.goto(stage.url + '/' + hash);
			await assertPeriod(page, title, value, label);
		}
		await navLink(page, 'Nutrizione', true);
		await assertPeriod(page, 'Nutrizione', today);
		await page.goto(stage.url + '/#tasks');
		await page.getByRole('heading', { name: 'Attività', exact: true }).waitFor();
		await page.goto(stage.url + '/#extras');
		await page.getByRole('heading', { name: 'Piani', exact: true }).waitFor();
		await page.goto(stage.url + '/#admin');
		await page.getByRole('heading', { name: 'Categorie', exact: true }).waitFor();
	} finally {
		await browser?.close();
		await stage.close();
	}
});

test('same-route picker changes keep layout draft mounted and external hash does not retarget a manual-food draft', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage();
		await stage.authorize(page);
		await page.goto(stage.url + '/#dashboard?day=' + historical);
		await dashboard(page);
		await page.getByText('Personalizza vista', { exact: true }).click();
		await page.getByLabel('Densità vista').selectOption('compact');
		await period(page).fill('2026-11-05');
		assert.equal(await page.getByLabel('Densità vista').inputValue(), 'compact');
		assert.equal(await page.getByRole('button', { name: 'Salva vista', exact: true }).isEnabled(), true);
		await page.goto(stage.url + '/#nutrition?day=' + historical);
		await page.getByRole('button', { name: 'Macro a mano', exact: true }).click();
		await page.getByLabel('Nome voce', { exact: true }).fill('Draft on October');
		await page.getByLabel('Proteine (g)', { exact: true }).fill('25');
		await page.evaluate(() => (location.hash = '#nutrition?day=2026-11-05'));
		await page.waitForURL(/#nutrition\?day=2026-10-05$/);
		assert.equal(await period(page).inputValue(), historical);
		assert.equal(await page.getByLabel('Nome voce', { exact: true }).inputValue(), 'Draft on October');
		await page.getByRole('button', { name: 'Registra macro', exact: true }).click();
		await page.locator('[data-diary-entry]').getByText('Draft on October', { exact: true }).waitFor();
		assert.equal((await stage.DB.prepare("SELECT day FROM web_food_diary WHERE name='Draft on October'").first()).day, historical);
	} finally {
		await browser?.close();
		await stage.close();
	}
});
