import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const day = '2026-10-05';
test('A busy dashboard keeps every appointment readable and first habit reachable above mobile navigation', async () => {
  const stage = await startAuthenticatedStage();
  let browser;
  try {
    for (let i=0; i<10; i++) await stage.DB.prepare("INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES(?,?,?,'18:00','Synthetic room','')").bind('Evento sintetico '+(i+1),day,`${String(8+i).padStart(2,'0')}:00`).run();
    browser = await chromium.launch({channel:'chrome',headless:true});
    const page = await browser.newPage({viewport:{width:375,height:812}, reducedMotion:'reduce'});
    await stage.authorize(page);
    await page.goto(stage.url+'/?mobileNav=legacy#dashboard?day='+day);
    await page.getByRole('button',{name:'Allenamento',exact:true}).waitFor();
    const rows = page.locator('.dashboard-columns > section:first-child .category-row');
    assert.deepEqual(await rows.locator('strong').allTextContents(), Array.from({length:10},(_,i)=>'Evento sintetico '+(i+1)));
    assert.equal(await rows.filter({visible:true}).count(),10);
    const g = await page.evaluate(()=>({habitBottom:document.querySelector('.habit-row').getBoundingClientRect().bottom,navTop:document.querySelector('.navigation').getBoundingClientRect().top,overflow:document.documentElement.scrollWidth>innerWidth}));
    assert.equal(g.overflow,false);
    assert.ok(g.habitBottom < g.navTop,`Busy agenda pushes the first habit under navigation: ${JSON.stringify(g)}`);
    await page.close();
  } finally { await browser?.close(); await stage.close(); }
});
