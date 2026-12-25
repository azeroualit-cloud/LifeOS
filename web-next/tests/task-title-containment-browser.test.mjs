import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const title = 'T'.repeat(160);
function geometry(loc) {
	return loc.evaluate((e) => {
		const wr = e.closest('.swipe-gesture'),
			r = wr.getBoundingClientRect(),
			q = document.createRange();
		q.selectNodeContents(e);
		const rects = [...q.getClientRects()].filter((b) => b.width && b.height),
			box = e.getBoundingClientRect();
		return {
			width: box.width,
			height: box.height,
			clipWidth: r.width,
			clipOverflow: getComputedStyle(wr).overflowX,
			contained: rects.every((b) => b.left >= r.left - 0.5 && b.right <= r.right + 0.5),
			lines: rects.length,
			visibleText: rects.reduce((sum, b) => sum + b.width, 0),
			rootOverflow: document.documentElement.scrollWidth > innerWidth,
		};
	});
}
for (const colorScheme of ['dark', 'light'])
	test(`valid maximum task title remains contained within swipe card and keyboard action works (${colorScheme})`, async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			await stage.DB.prepare("INSERT INTO os_tasks(title,list_kind,notes) VALUES(?,'action','Synthetic')").bind(title).run();
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			for (const width of [320, 375, 1440, 1792]) {
				const p = await browser.newPage({ viewport: { width, height: 812 }, colorScheme, reducedMotion: 'reduce' });
				await stage.authorize(p);
				await p.goto(stage.url + '/#activities');
				const long = p.getByText(title, { exact: true }),
					short = p.getByText('Attivita prova', { exact: true });
				await long.waitFor();
				const g = await geometry(long),
					s = await geometry(short);
				console.log(JSON.stringify({ colorScheme, width, g, short: s }));
				assert.equal(g.rootOverflow, false);
				assert.equal(g.clipOverflow, 'clip');
				assert.equal(g.contained, true, 'every text fragment must fit the swipe clipping box');
				assert.equal(s.lines, 1);
				assert.equal(s.width, 90.515625);
				assert.equal(s.height, 19);
				assert.equal(s.contained, true);
				const complete = p.getByRole('button', { name: 'Completa ' + title, exact: true });
				await complete.focus();
				const focus = await complete.evaluate(async (e) => {
					await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
					const a = e.getBoundingClientRect(),
						b = document.querySelector('.navigation').getBoundingClientRect();
					return {
						focused: document.activeElement === e,
						height: a.height,
						covered:
							getComputedStyle(document.querySelector('.navigation')).position === 'fixed' &&
							a.y < b.bottom &&
							a.bottom > b.y &&
							a.x < b.right &&
							a.right > b.x,
					};
				});
				assert.equal(focus.focused, true);
				assert.ok(focus.height >= 44);
				assert.equal(focus.covered, false);
				await complete.press('Enter');
				await p.getByRole('button', { name: 'Riapri ' + title, exact: true }).waitFor();
				assert.equal((await stage.DB.prepare('SELECT status FROM os_tasks WHERE title=?').bind(title).first()).status, 'done');
				await p.getByRole('button', { name: 'Riapri ' + title, exact: true }).press('Enter');
				await complete.waitFor();
				await p.close();
			}
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
