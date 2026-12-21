import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:860}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
  await page.goto(new URL('../mock/gallery.html',import.meta.url).href);
  await page.locator('[data-edit=dose]').click({timeout:2000});
  await page.locator('[name=amount]').fill('3');
  await page.locator('[name=amount]').press('Enter');
  const body=await page.locator('body').innerText();
  assert.match(body,/57%/);assert.match(body,/62%/);
  await page.locator('nav a[href="#lab"]').click();
  for(let id=1;id<=19;id++){
   await page.selectOption('#styleId',String(id));
   await page.waitForTimeout(100);
   const stage=page.locator('#stage');
   const btn=stage.locator('button:enabled').first();
   if(await btn.count())await btn.click({timeout:2000});
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))errors.push('overflow '+id);
   if(!await stage.locator('canvas, svg, button, input, css-doodle, pre').count())errors.push('empty '+id);
   if(process.env.LIFEOS_PREVIEWS && width===390)await stage.screenshot({path:process.env.LIFEOS_PREVIEWS+'/style'+id+'.png'});
  }
  console.log(width,errors);assert.deepEqual(errors,[]);
  await page.close();
 }
}finally{await browser.close()}
