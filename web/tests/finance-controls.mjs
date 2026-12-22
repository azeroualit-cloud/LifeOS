import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const files = process.argv.slice(2);
assert.equal(files.length,2,'Pass the offline original and candidate HTML paths');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH ||
  (process.platform==='win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined)});
try {
  for (const width of [390,1366]) {
    const baseline = {};
    for (const [index,file] of files.entries()) {
      const page = await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
      page.setDefaultTimeout(3500);
      const errors = [];
      page.on('pageerror',error=>errors.push(error.message));
      await page.route(/^https?:/,route=>route.abort());
      await page.goto(pathToFileURL(file).href);
      await page.waitForSelector('.loSummary button');
      await page.evaluate(()=>setView('movements'));
      await page.waitForSelector('#type-filter button');
      const measure = () => page.evaluate(() => {
        const controls = [...document.querySelectorAll('#finance-tabs button,#type-filter button')].filter(e=>e.offsetWidth);
        return controls.map(el=>{
          const style=getComputedStyle(el);
          return {height:el.offsetHeight,width:el.offsetWidth,bg:style.backgroundColor,
            color:style.color,clipped:el.scrollWidth>el.clientWidth+1};
        });
      });
      for(const theme of ['dark','light']){
        await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
        const metrics=await measure();
        console.log(width,theme,index?'candidate':'original',metrics.map(m=>m.height));
        assert.equal(metrics.length,7);
        const layout=metrics.map(({height,...rest})=>rest);
        if (!index) { baseline[theme]=layout; continue; }
        assert.deepEqual(layout,baseline[theme]);
        assert.ok(metrics.every(m=>m.height>=44 && !m.clipped));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      }
      if(index){
        await page.locator('[data-type-filter="Da verificare"]').click();
        await page.waitForSelector('[data-type-filter="Da verificare"][aria-checked=true]');
        assert.equal(await page.locator('#type-filter [aria-checked=true]').count(),1);
        await page.evaluate(()=>document.documentElement.style.setProperty('--ui-target','52px'));
        assert.ok((await measure()).every(m=>m.height>=52));
        await page.evaluate(()=>document.documentElement.style.removeProperty('--ui-target'));
        await page.locator('.page-fab .fab-button').click();
        await page.locator('.modal .form-actions .save:visible').waitFor();
        await page.locator('.modal .form-actions button:visible').filter({hasText:'Annulla'}).click();
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }
} finally { await browser.close(); }
