import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const out=await mkdtemp(join(tmpdir(),'lifeos-nutrition-quality-'));
const day='2026-12-20';const id='00000000-0000-4000-8000-000000000701';
const app=await startAuthenticatedStage();let browser;
try {
 await app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,grams,kcal,protein,carbs,fat,fibre,revision,modified,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,day,day+'T13:00:00Z','Piatto sintetico con ingredienti e preparazioni lunghe, pasta, pollo e verdure',450,2346,138,313,84.6,26.8,1,1,JSON.stringify({nutrientValues:{magnesium:60,potassium:150}})).run();
 await app.DB.prepare('INSERT INTO web_settings VALUES(?,?,?)').bind('nutrition-targets',JSON.stringify({calories:3300,protein:135,carbohydrate:444,fat:110,fibre:30}),1).run();
 browser=process.env.LIFEOS_QUALITY_ENGINE==='webkit' ? await webkit.launch({headless:true}) : await chromium.launch({channel:'chrome',headless:true});
 const report=[];
 for(const width of [320,375,1440,2560]) {
  const page=await browser.newPage({viewport:{width,height:900},colorScheme:'dark',reducedMotion:'reduce'});
  await app.authorize(page);await page.goto(app.url+'/#nutrition');await page.getByLabel('Giorno',{exact:true}).fill(day);await page.locator('[data-diary-entry]').first().waitFor();await page.waitForFunction(()=>document.querySelector('.nutrition-macros--balanced'));
  for(const name of ['current']){
   const g=await page.evaluate(()=>{const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom}};return {nav:box(document.querySelector('.segmented-actions')),actions:[...document.querySelectorAll('.segmented-actions button')].map(e=>({...box(e),label:e.textContent,scroll:e.scrollWidth>e.clientWidth})),macros:box(document.querySelector('.nutrition-macros').closest('.panel')),metrics:[...document.querySelectorAll('.nutrition-metric')].map(e=>({...box(e),label:e.querySelector('span').textContent,scroll:e.scrollWidth>e.clientWidth})),firstFood:box(document.querySelector('[data-diary-entry]')),overflow:document.documentElement.scrollWidth>innerWidth}});
   report.push({width,name,...g});await page.screenshot({path:join(out,`${name}-${width}.png`)});
  }
  await page.close();
 }
 await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({out,summary:report.map(({width,name,nav,macros,firstFood,overflow,actions,metrics})=>({width,name,nav:nav.h,macros:macros.h,firstFood:firstFood.y,overflow,actionMin:Math.min(...actions.map(a=>a.h)),clipped:actions.some(a=>a.scroll)||metrics.some(m=>m.scroll)}))}));
}finally{await browser?.close();await app.close()}
