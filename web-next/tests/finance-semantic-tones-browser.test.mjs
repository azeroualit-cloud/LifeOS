import { togglePrivacy, revealNav, closeNav } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const exact = (name) => ({ name, exact: true }),
	fmt = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }),
	masked = '\u2022\u2022\u2022\u2022 \u20ac';
const rows = [
	[101, 'Semantic expense', -100, 'Spesa', 'fuel', 'Benzina', 'expense'],
	[102, 'Semantic income', 50, 'Entrata', 'salary', 'Stipendio', 'income'],
	[103, 'Semantic refund', 10, 'Spesa', 'fuel', 'Benzina', 'positive'],
	[104, 'Semantic transfer out', -20, 'Trasferimento', null, '', 'neutral'],
	[105, 'Semantic transfer in', 20, 'Trasferimento', null, '', 'neutral'],
	[106, 'Semantic investment', -40, 'Investimento', null, '', 'neutral'],
	[107, 'Semantic unresolved', -9, 'Da verificare', null, '', 'neutral'],
	[108, 'Semantic zero', 0, 'Spesa', 'fuel', 'Benzina', 'neutral'],
	[109, 'Semantic bad sign', -4, 'Entrata', 'salary', 'Stipendio', 'neutral'],
	[110, 'Semantic category mismatch', -5, 'Spesa', 'salary', 'Stipendio', 'neutral'],
	[111, 'Semantic explicit refund', 7, 'Rimborso', 'fuel', 'Benzina', 'positive'],
];
async function seed(s) {
	for (const [id, title, amount, storage, categoryId, category] of rows) {
		await s.DB.prepare(
			'INSERT INTO movements(source_row,description,amount,actual_date,account,status,movement_type,category) VALUES(?,?,?,?,?,?,?,?)',
		)
			.bind(id, title, amount, '2026-10-10', 'Trade Republic', 'Eseguito', storage, category)
			.run();
		if (categoryId)
			await s.DB.prepare('INSERT INTO finance_movement_category_v2 VALUES(?,?,?,?,?,?)')
				.bind('synthetic', id, categoryId, category, 'manual', 1)
				.run();
	}
}
async function checkTone(locator, tone) {
	assert.equal(await locator.getAttribute('data-value-tone'), tone);
	const colors = await locator.evaluate((el, tone) => {
		const probe = document.createElement('span');
		probe.style.color = tone === 'neutral' ? 'var(--ink)' : `var(--tone-${tone})`;
		el.append(probe);
		const value = {
			actual: getComputedStyle(el).color,
			expected: getComputedStyle(probe).color,
			ink: getComputedStyle(el).getPropertyValue('--ink').trim(),
			token: getComputedStyle(el)
				.getPropertyValue('--tone-' + tone)
				.trim(),
		};
		probe.remove();
		return value;
	}, tone);
	assert.equal(colors.actual, colors.expected, `${tone} computed color uses shared token`);
	if (tone !== 'neutral') assert.ok(colors.token && colors.token !== colors.ink, `${tone} must be distinguishable from ordinary ink`);
}
async function setup() {
	const s = await startAuthenticatedStage();
	await seed(s);
	const b = await chromium.launch({ channel: 'chrome', headless: true });
	const p = await b.newPage({ viewport: { width: 375, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });
	p.setDefaultTimeout(7500);
	await s.authorize(p);
	await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
	return {
		s,
		b,
		p,
		close: async () => {
			await b.close();
			await s.close();
		},
	};
}
async function theme(p, name) {
	await (await revealNav(p)).getByRole('combobox', exact('Tema')).selectOption(name);
	await closeNav(p);
	await p.waitForFunction((t) => document.documentElement.dataset.theme === t, name);
}
const flowDefs = [
	['income', 'income'],
	['expenses', 'expense'],
	['refunds', 'positive'],
	['net', 'negative'],
];
test(
	'Overview cashflow uses semantic value colors, respects zero/unavailable and visual privacy in both themes',
	{ timeout: 45000 },
	async () => {
		const h = await setup();
		try {
			const { p } = h;
			await p.goto(h.s.url + '/#overview');
			const flow = (id) => p.locator(`[data-finance-flow="${id}"]`);
			await flow('income').waitFor();
			for (const t of ['dark', 'light']) {
				await theme(p, t);
				for (const [id, tone] of flowDefs) await checkTone(flow(id), tone);
				assert.match(await flow('net').locator('.odometer').getAttribute('aria-label'), /^-/);
				const toggle = p.locator('.finance-privacy-toggle');
				await togglePrivacy(p);
				for (const [id] of flowDefs) {
					await checkTone(flow(id), 'neutral');
					assert.equal(await flow(id).locator('.odometer').getAttribute('aria-label'), masked);
				}
				await togglePrivacy(p);
			}
			await p.getByLabel('Giorno', { exact: true }).fill('2026-10-01');
			await p.waitForFunction(() =>
				document.querySelector('[data-finance-flow="net"] .odometer')?.getAttribute('aria-label')?.startsWith('0,00'),
			);
			for (const [id] of flowDefs) await checkTone(flow(id), 'neutral');
			await h.s.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(500,'Benzina','malformed','2026-10-01','Trade Republic','Eseguito','Spesa')",
			).run();
			await p.getByRole('button', exact('Aggiorna')).click();
			await p.getByText('Flussi non disponibili.', { exact: true }).waitFor();
			assert.equal(await p.locator('[data-finance-flow]').count(), 0);
			assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		} finally {
			await h.close();
		}
	},
);

test('Movement register uses semantic backend type, not sign-only color, and masks all color cues', { timeout: 45000 }, async () => {
	const h = await setup();
	try {
		const { p } = h;
		await p.goto(h.s.url + '/#movements');
		const row = (title) => p.locator('.movement-list li').filter({ has: p.getByText(title, { exact: true }) });
		await row(rows[0][1]).waitFor();
		for (const t of ['dark', 'light']) {
			await theme(p, t);
			for (const [, title, amount, storage, , , tone] of rows) {
				const r = row(title),
					v = r.locator('.number');
				await checkTone(v, tone);
				assert.equal((await v.innerText()).replace(/\s/g, ''), fmt.format(amount).replace(/\s/g, ''));
				const kind = storage === 'Spesa' && amount > 0 ? 'Rimborso' : storage;
				assert.ok((await r.innerText()).includes(kind), `${title} retains non-color textual type cue`);
			}
			const toggle = p.locator('.finance-privacy-toggle');
			await togglePrivacy(p);
			for (const [, title] of rows) {
				const v = row(title).locator('.number');
				await checkTone(v, 'neutral');
				assert.equal((await v.innerText()).replace(/\s/g, ''), masked.replace(/\s/g, ''));
			}
			await togglePrivacy(p);
		}
		assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await h.close();
	}
});
