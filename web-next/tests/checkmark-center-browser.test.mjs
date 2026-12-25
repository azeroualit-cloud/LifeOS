import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
async function geometry(loc) {
	return loc.evaluate((e) => {
		const b = e.getBoundingClientRect(),
			c = e.querySelector('.habit-check').getBoundingClientRect(),
			s = getComputedStyle(e);
		return {
			width: b.width,
			height: b.height,
			padding: s.padding,
			iconWidth: c.width,
			iconHeight: c.height,
			dx: (c.left + c.right - b.left - b.right) / 2,
			dy: (c.top + c.bottom - b.top - b.bottom) / 2,
		};
	});
}
for (const colorScheme of ['dark', 'light'])
	test(`shared icon-only Checkmark is centered without resizing Calendar or task actions (${colorScheme})`, async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			const day = romeDay();
			await stage.DB.prepare("INSERT INTO os_events(title,day,start_time,end_time) VALUES('Synthetic icon event',?,'09:00','10:00')")
				.bind(day)
				.run();
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			for (const width of [320, 375, 1440, 1792]) {
				const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, reducedMotion: 'reduce' });
				await stage.authorize(p);
				await p.goto(stage.url + '/#activities');
				let action = p.getByRole('button', { name: 'Completa Attivita prova', exact: true });
				await action.waitFor();
				const task = await geometry(action);
				assert.deepEqual(task, { width: 60, height: 44, padding: '6px 16px', iconWidth: 26, iconHeight: 26, dx: 0, dy: 0 });
				await p.goto(stage.url + '/#calendar?month=' + day.slice(0, 7));
				action = p.getByRole('button', { name: 'Completa incontro Synthetic icon event', exact: true });
				await action.waitFor();
				const calendar = await geometry(action);
				console.log(JSON.stringify({ colorScheme, width, task, calendar }));
				assert.deepEqual(calendar, { width: 44, height: 44, padding: '6px', iconWidth: 26, iconHeight: 26, dx: 0, dy: 0 });
				await action.focus();
				await action.press('Enter');
				const reopen = p.getByRole('button', { name: 'Riapri incontro Synthetic icon event', exact: true });
				await reopen.waitFor();
				assert.deepEqual(await geometry(reopen), calendar);
				await reopen.press('Enter');
				await action.waitFor();
				await p.close();
			}
		} finally {
			await browser?.close();
			await stage.close();
		}
	});
