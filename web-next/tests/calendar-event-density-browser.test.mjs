import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

test('Calendar event title and check action share a row when the day card has room', async () => {
  const stage = await startAuthenticatedStage(); let browser;
  try {
    await stage.DB.prepare("INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES('Meeting early','2027-01-05','08:00','09:00','Synthetic room','')").run();
    browser = await chromium.launch({channel:'chrome',headless:true});
    for (const width of [320,375,1440]) {
      const p=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
      await stage.authorize(p); await p.goto(stage.url+'/#calendar?month=2027-01');
      if(width<680) await p.getByLabel('Giorno calendario',{exact:true}).fill('2027-01-05');
      const title=p.getByRole('button',{name:'Apri incontro Meeting early'}); await title.waitFor();
      const chip=p.locator('.event-chip').filter({has:title});
      const check=chip.getByRole('button',{name:'Completa incontro Meeting early'}); await check.waitFor();
      const g=await chip.evaluate(e=>{const box=x=>{const r=x.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height}};return {title:box(e.querySelector('.event-title')),check:box(e.querySelector('.event-check')),time:box(e.querySelector('small')),card:box(e),overflow:document.documentElement.scrollWidth>innerWidth}});
      assert.equal(g.overflow,false); assert.ok(g.check.w>=44&&g.check.h>=44&&g.title.h>=44);
      assert.ok(g.title.right<=g.check.x && g.check.y<g.title.bottom,`Separate action row wastes event space: ${JSON.stringify(g)}`);
      assert.ok(g.time.bottom<=g.card.bottom&&g.check.right<=g.card.right);
      await p.close();
    }
  } finally {await browser?.close();await stage.close()}
});

test('Calendar narrow toolbar groups four operation buttons into two rows without clipping labels', async () => {
  const stage=await startAuthenticatedStage(); let browser;
  try {
    browser=await chromium.launch({channel:'chrome',headless:true});
    const p=await browser.newPage({viewport:{width:320,height:900},reducedMotion:'reduce'});
    await stage.authorize(p);await p.goto(stage.url+'/#calendar?month=2027-01');
    const add=p.getByRole('button',{name:'Nuovo incontro',exact:true});await add.waitFor();
    await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Nuovo incontro'&&!b.disabled));
    const names=['Modifica turno','Mostra incontri personali','Nuovo incontro personale','Nuovo incontro'];
    const boxes=[];for(const name of names) boxes.push(await p.getByRole('button',{name,exact:true}).evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,h:r.height,w:r.width,clipped:e.scrollWidth>e.clientWidth||e.scrollHeight>e.clientHeight}}));
    assert.ok(boxes.every(b=>b.w>=44&&b.h>=44&&!b.clipped));
    assert.ok(Math.abs(boxes[0].y-boxes[1].y)<1&&boxes[0].right<=boxes[1].x,JSON.stringify(boxes));
    assert.ok(Math.abs(boxes[2].y-boxes[3].y)<1&&boxes[2].right<=boxes[3].x,JSON.stringify(boxes));
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await p.close();
  } finally {await browser?.close();await stage.close()}
});
