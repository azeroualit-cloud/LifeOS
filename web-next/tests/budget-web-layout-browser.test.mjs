import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const endpoint = '/api/v2/settings/web-layout?page=budget';
const metrics = (p) =>
	p.locator('.budget-hero .metric-grid [data-budget-value]').evaluateAll((els) =>
		els.map((e) => ({
			id: e.getAttribute('data-budget-value'),
			value: e.querySelector('.odometer')?.getAttribute('aria-label') ?? e.textContent,
		})),
	);
const columns = (p, s) =>
	p.locator(s).evaluate(
		(e) =>
			getComputedStyle(e)
				.gridTemplateColumns.split(' ')
				.filter((x) => x !== '0px').length,
	);
const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function open(p) {
	await p.getByText('Personalizza vista', { exact: true }).click();
	await p.getByLabel('Densit\u00e0 vista').waitFor();
}
async function save(p) {
	const response = p.waitForResponse((r) => r.url().includes(endpoint) && r.request().method() === 'POST');
	await p.getByRole('button', { name: 'Salva vista', exact: true }).click();
	assert.equal((await response).status(), 200);
	await p.getByText('Configurazione salvata.', { exact: true }).waitFor();
	await p.getByText('Personalizza vista', { exact: true }).click();
}
test('Budget settings keep required amounts and commitments fixed, optional Piani preview and grid persist via keyboard, reset restores defaults', async () => {
	const s = await startAuthenticatedStage();
	let b;
	try {
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 1792, height: 900 } });
		p.setDefaultTimeout(5000);
		await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
		await s.authorize(p);
		await p.goto(s.url + '/#budget');
		await p.locator('[data-budget-value=remaining]').waitFor();
		const before = await metrics(p);
		assert.deepEqual(
			before.map((x) => x.id),
			['salary', 'committed', 'spent'],
		);
		assert.equal(await columns(p, '.budget-detail-grid'), 2);
		const residual = await p.locator('[data-budget-value=remaining]').innerText();
		await open(p);
		for (const label of ['Reddito medio effettivo', 'Impegnato', 'Speso', 'Impegni del mese']) {
			const check = p.getByLabel('Mostra ' + label + ' (sempre visibile)', { exact: true });
			assert.equal(await check.isChecked(), true);
			assert.equal(await check.isDisabled(), true);
			assert.match(await check.evaluate((e) => e.closest('label').textContent), /Sempre visibile/);
		}
		await p.getByLabel('Colonne Indicatori del budget').selectOption('1');
		await p.getByLabel('Colonne Dettagli budget').selectOption('1');
		await p.getByLabel('Densit\u00e0 vista').selectOption('compact');
		await p.getByLabel('Mostra Piani', { exact: true }).uncheck();
		const up = p.getByRole('button', { name: 'Sposta su Speso', exact: true });
		await up.focus();
		await p.keyboard.press('Enter');
		assert.equal(await up.evaluate((e) => document.activeElement === e), true, 'keyboard focus remains on reordered item');
		await up.focus();
		await p.keyboard.press('Enter');
		await save(p);
		await p.locator('.budget-hero .metric-grid[data-web-columns="1"]').waitFor();
		assert.deepEqual(await metrics(p), [before[2], before[0], before[1]]);
		assert.equal(await columns(p, '.budget-hero .metric-grid'), 1);
		assert.equal(await p.getByRole('heading', { name: 'Piani', exact: true, includeHidden: true }).count(), 0);
		assert.equal(await p.getByRole('heading', { name: 'Impegni del mese', exact: true }).count(), 1);
		assert.equal(await p.locator('[data-budget-value=remaining]').innerText(), residual);
		assert.equal(await p.getByRole('heading', { name: 'Stime', exact: true }).count(), 1);
		assert.match(await p.locator('.budget-hero small').innerText(), /mesi osservati/);
		await p.reload();
		await p.locator('.budget-hero .metric-grid[data-web-columns="1"]').waitFor();
		assert.deepEqual(await metrics(p), [before[2], before[0], before[1]]);
		for (const width of [320, 375, 1440, 1792]) {
			await p.setViewportSize({ width, height: 900 });
			assert.equal(await noOverflow(p), true);
			assert.equal(await columns(p, '.budget-hero .metric-grid'), 1);
			assert.equal(await p.getByRole('heading', { name: 'Impegni del mese', exact: true }).count(), 1);
		}
		await p.setViewportSize({ width: 320, height: 900 });
		await open(p);
		assert.equal(await noOverflow(p), true);
		await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).click();
		await save(p);
		await p.locator('.budget-hero .metric-grid[data-web-columns="auto"]').waitFor();
		assert.deepEqual(await metrics(p), before);
		assert.equal(await p.getByRole('heading', { name: 'Piani', exact: true }).count(), 1);
		await p.setViewportSize({ width: 1792, height: 900 });
		assert.equal(await columns(p, '.budget-detail-grid'), 2);
		assert.equal(await p.locator('[data-budget-value=remaining]').innerText(), residual);
		await navLink(p, 'Dashboard');
		await p.locator('[data-dashboard-metric=budget]').waitFor();
		assert.equal(await p.locator('.dashboard-metrics').getAttribute('data-web-columns'), 'auto');
	} finally {
		await b?.close();
		await s.close();
	}
});

test('Budget hidden preview cannot conceal error/recovery; invalid stored required visibility falls back without rewriting it', async () => {
	const s = await startAuthenticatedStage();
	let b;
	const layout = {
		version: 1,
		density: 'comfortable',
		groups: {
			metrics: { columns: 'auto', order: ['salary', 'committed', 'spent'], hidden: [] },
			details: { columns: 'auto', order: ['plans', 'commitments'], hidden: ['plans'] },
		},
	};
	try {
		await s.DB.prepare("INSERT INTO web_settings VALUES('web-layout-v1:budget',?,1234)").bind(JSON.stringify(layout)).run();
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(5000);
		await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
		await s.authorize(p);
		await p.route('**/api/v2/finance/budget?*', async (r) => {
			const upstream = await r.fetch(),
				data = await upstream.json();
			data.complete = false;
			data.salaryCents = 120000;
			data.unknownCount = 2;
			data.unknownCents = 123;
			await r.fulfill({ response: upstream, json: data });
		});
		let settingsReads = 0;
		await p.route('**/api/v2/finance/budget-settings', async (r) => {
			if (settingsReads++ === 0) await r.fulfill({ status: 503, body: 'Unavailable' });
			else await r.continue();
		});
		await p.goto(s.url + '/#budget');
		await p.locator('.budget-detail-grid[data-web-columns="auto"] > .panel').first().waitFor();
		await p.getByRole('heading', { name: 'Piani', exact: true, includeHidden: true }).waitFor({ state: 'detached' });
		await p.getByText('Budget incompleto: controlla le fonti e le categorie.', { exact: true }).waitFor();
		await p.getByText('2 movimenti da classificare.', { exact: true }).waitFor();
		assert.equal((await metrics(p)).length, 3);
		assert.equal(await p.locator('[data-budget-value=remaining]').count(), 1);
		await p.getByRole('button', { name: 'Stime ricorrenti', exact: true }).click();
		await p.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		await p.getByRole('button', { name: 'Riprova', exact: true }).click();
		await p.getByLabel('Categoria stima', { exact: true }).waitFor();
		const invalid = structuredClone(layout);
		invalid.groups.details.hidden = ['commitments'];
		const raw = JSON.stringify(invalid);
		await s.DB.prepare("UPDATE web_settings SET doc=?,modified=modified+1 WHERE key='web-layout-v1:budget'").bind(raw).run();
		await p.reload();
		await p.getByRole('heading', { name: 'Impegni del mese', exact: true }).waitFor();
		await p.getByRole('heading', { name: 'Piani', exact: true }).waitFor();
		await p.getByText('2 movimenti da classificare.', { exact: true }).waitFor();
		await p.getByText('Personalizza vista', { exact: true }).click();
		await p.getByText('Preferenze non disponibili: viene mostrata la vista predefinita.', { exact: true }).waitFor();
		assert.equal(await p.getByRole('button', { name: 'Salva vista', exact: true }).isDisabled(), true);
		assert.equal(await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).isDisabled(), true);
		assert.equal((await s.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:budget'").first()).doc, raw);
	} finally {
		await b?.close();
		await s.close();
	}
});
