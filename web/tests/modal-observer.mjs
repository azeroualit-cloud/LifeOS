import {chromium} from 'playwright';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  await page.evaluate(async()=>{
    window.modalGlobalScans=0;const query=document.body.querySelectorAll.bind(document.body);document.body.querySelectorAll=(selector)=>{if(selector.includes('.modal:not([data-ux])'))window.modalGlobalScans++;return query(selector);};
    const detached=document.createElement('div');detached.className='modal';document.body.append(detached);
    queueMicrotask(()=>detached.remove());
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const attached=document.createElement('div');attached.className='modal';attached.id='observer-fixture';document.body.append(attached);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>window.modalGlobalScans),0);assert.equal(await page.locator('#observer-fixture').getAttribute('data-ux'),'1');console.log('Detached modal frame ignored; connected modal still armed');
}finally{await browser.close()}
