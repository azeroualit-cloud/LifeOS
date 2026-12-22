import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  for (const width of [390,1366]) {
    const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(3500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,r=>r.abort());
    await page.goto(pathToFileURL(process.argv[2]).href);
    await page.waitForSelector('.loSummary button');
    assert.equal(await page.evaluate(()=>lifeOSLocalMode.mode),'demo');
    await page.locator('.loSummary [data-desk-go="tasks"]').click();
    const input=page.locator('#tasks [data-t99-add] input:visible').first();
    const title='Prova <locale> & caffè';
    await input.fill(title);
    await input.press('Enter');
    const row=page.locator('#tasks [data-life-drag-row]').filter({hasText:title});
    await row.waitFor();
    const id=await row.getAttribute('data-life-drag-row');
    const check=async status=>{
      await page.waitForFunction(([id,status])=>life.data.tasks.some(t=>String(t.id)===id && t.status===status),[id,status]);
      assert.equal(await row.count(),1);
      assert.equal(await row.getAttribute('data-life-drag-row'),id);
    };
    await check('todo');
    await row.locator('.os-check').click();
    await check('done');
    const completed=page.locator('#tasks details.os-completed').filter({hasText:title});
    if(!await row.isVisible())await completed.locator('summary').click();
    await row.locator('.os-check').click();
    await check('todo');
    await row.waitFor();
    assert.deepEqual(errors,[]);
    console.log(width,'task create, complete and reopen under one ID OK');
    await page.close();
  }
} finally { await browser.close(); }
