import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const habit = 'H'.repeat(100),
	food = 'Q'.repeat(120),
	task = 'T'.repeat(160),
	day = '2026-10-05';
async function seeded(stage) {
	await stage.DB.batch([
		stage.DB.prepare(
			'INSERT INTO os_routines(title,position,schedule_json) VALUES(?,2,\'{"mode":"daily","intervalDays":1,"weekdays":[],"startDate":""}\')',
		).bind(habit),
		stage.DB.prepare(
			"INSERT INTO web_foods(id,name,family,basis,kcal,protein,carbs,fat,micro,updated_at) VALUES('align-long-food',?,'meal','g',100,10,10,1,'{}','2026-12-01T12:00:00Z')",
		).bind(food),
		stage.DB.prepare(
			"INSERT INTO web_foods(id,name,family,basis,kcal,protein,carbs,fat,micro,updated_at) VALUES('align-short-food','Normal food','meal','g',100,10,10,1,'{}','2026-12-01T12:00:00Z')",
		),
		stage.DB.prepare("INSERT INTO os_tasks(title,list_kind,notes) VALUES(?,'action','Synthetic')").bind(task),
	]);
}
async function box(loc) {
	return loc.evaluate((e) => {
		const r = e.getBoundingClientRect(),
			p = e.parentElement.getBoundingClientRect(),
			s = getComputedStyle(e),
			ps = getComputedStyle(e.parentElement);
		const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT),
			rs = [];
		let n;
		while ((n = walker.nextNode())) {
			if (!n.textContent.trim() || n.parentElement.closest('[aria-hidden=true]')) continue;
			const q = document.createRange();
			q.selectNodeContents(n);
			for (const b of q.getClientRects()) if (b.width && b.height) rs.push(b);
		}
		const u = rs.length
			? {
					left: Math.min(...rs.map((b) => b.left)),
					right: Math.max(...rs.map((b) => b.right)),
					top: Math.min(...rs.map((b) => b.top)),
					bottom: Math.max(...rs.map((b) => b.bottom)),
				}
			: null;
		return {
			w: r.width,
			h: r.height,
			left: r.left,
			right: r.right,
			parentWidth: p.width,
			parentContentLeft: p.left + parseFloat(ps.paddingLeft) + parseFloat(ps.borderLeftWidth),
			parentContentRight: p.right - parseFloat(ps.paddingRight) - parseFloat(ps.borderRightWidth),
			parentLeft: p.left,
			parentRight: p.right,
			content: u,
			lines: rs.length,
			parentScroll: e.parentElement.scrollWidth,
			parentClient: e.parentElement.clientWidth,
			rootWidth: document.documentElement.scrollWidth,
			viewport: innerWidth,
			padding: s.padding,
			textAlign: s.textAlign,
		};
	});
}
async function focused(loc) {
	await loc.focus();
	return loc.evaluate(async (e) => {
		await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
		const a = e.getBoundingClientRect(),
			n = document.querySelector('.navigation'),
			b = n.getBoundingClientRect();
		return {
			focused: document.activeElement === e,
			covered: getComputedStyle(n).position === 'fixed' && a.y < b.bottom && a.bottom > b.y && a.x < b.right && a.right > b.x,
		};
	});
}
for (const colorScheme of ['dark', 'light'])
	test(`valid maximum routine labels reflow while confirmed keyboard action and short labels retained (${colorScheme})`, async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			await seeded(stage);
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			for (const width of [320, 375, 1440, 1792]) {
				const p = await browser.newPage({ viewport: { width, height: 812 }, colorScheme, reducedMotion: 'reduce' });
				await stage.authorize(p);
				await p.goto(stage.url + '/#dashboard?day=' + day);
				const long = p.getByRole('button', { name: habit, exact: true });
				await long.waitFor();
				const g = await box(long),
					short = await box(p.getByRole('button', { name: 'Allenamento', exact: true })),
					refresh = await box(p.getByRole('button', { name: 'Aggiorna', exact: true }));
				console.log(JSON.stringify({ colorScheme, width, kind: 'habit', g, short, refresh }));
				assert.equal(g.rootWidth, g.viewport);
				assert.ok(g.w <= g.parentWidth);
				assert.ok(g.content.right <= g.right + 0.5);
				assert.ok(g.content.left >= g.left);
				assert.equal(short.h, 44);
				// The row uses the current panel's content width rather than a fixed
				// viewport-to-width mapping that silently depends on sidebar geometry.
				for (const row of [g, short]) {
					assert.ok(Math.abs(row.left - row.parentContentLeft) <= 1);
					assert.ok(Math.abs(row.right - row.parentContentRight) <= 1);
					assert.ok(row.parentScroll <= row.parentClient + 1);
				}
				assert.ok(Math.abs(short.w - g.w) <= 1);
				assert.equal(short.padding, '6px 0px');
				assert.equal(refresh.h, 44);
				assert.equal(refresh.w, 91.03125);
				assert.equal(refresh.padding, '6px 16px');
				assert.deepEqual(await focused(long), { focused: true, covered: false });
				await long.press('Enter');
				await p.getByRole('button', { name: habit, exact: true, pressed: true }).waitFor();
				assert.equal(
					(
						await stage.DB.prepare(
							'SELECT count(*) n FROM os_routine_checks c JOIN os_routines r ON c.routine_id=r.id WHERE r.title=? AND c.day=?',
						)
							.bind(habit, day)
							.first()
					).n,
					1,
				);
				await long.press('Enter');
				await p.getByRole('button', { name: habit, exact: true, pressed: false }).waitFor();
				await p.close();
			}
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
for (const colorScheme of ['dark', 'light'])
	test(`valid maximum food result labels remain fully readable and keyboard selectable (${colorScheme})`, async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			await seeded(stage);
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			for (const width of [320, 375, 1440, 1792]) {
				const p = await browser.newPage({ viewport: { width, height: 812 }, colorScheme, reducedMotion: 'reduce' });
				await stage.authorize(p);
				await p.goto(stage.url + '/#nutrition?day=' + day);
				await p.getByRole('button', { name: 'Aggiungi voce', exact: true }).click();
				const search = p.getByLabel('Cerca alimento', { exact: true });
				await Promise.all([
					p.waitForResponse(
						(r) => r.url().includes('/api/v2/nutrition/foods?') && new URL(r.url()).searchParams.get('q') === 'Normal food',
					),
					search.fill('Normal food'),
				]);
				const short = p.getByRole('button', { name: 'Normal food', exact: true });
				await short.waitFor();
				const s = await box(short);
				await Promise.all([
					p.waitForResponse((r) => r.url().includes('/api/v2/nutrition/foods?') && new URL(r.url()).searchParams.get('q') === 'QQQQQQQQ'),
					search.fill('QQQQQQQQ'),
				]);
				const long = p.getByRole('button', { name: food, exact: true });
				await long.waitFor();
				assert.equal(await long.evaluate((e) => e.classList.contains('button--wrap-label')), true);
				assert.equal(
					await p.getByRole('button', { name: 'Aggiorna', exact: true }).evaluate((e) => e.classList.contains('button--wrap-label')),
					false,
				);
				const g = await box(long);
				console.log(JSON.stringify({ colorScheme, width, kind: 'food', g, short: s }));
				assert.ok(g.parentScroll <= g.parentClient + 1);
				assert.ok(g.w <= g.parentWidth + 0.5);
				assert.ok(g.content.right <= g.right + 0.5);
				assert.ok(g.content.left >= g.left);
				assert.equal(g.rootWidth, g.viewport);
				assert.equal(s.h, 44);
				assert.equal(s.w, 112.984375);
				assert.equal(s.padding, '6px 16px');
				assert.deepEqual(await focused(long), { focused: true, covered: false });
				await long.press('Enter');
				const chosen = p.locator('.category-row strong').filter({ hasText: food });
				await chosen.waitFor();
				assert.equal(await p.getByLabel('Quantità', { exact: true }).isEnabled(), true);
				assert.equal(
					await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
					true,
					'selected long food metadata must also reflow',
				);
				await p.close();
			}
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
