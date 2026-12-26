import {chromium} from 'playwright';
import {startAuthenticatedStage} from './helpers/authenticated-stage.mjs';
import {mkdir} from 'node:fs/promises';import {join} from 'node:path';
const out=join(process.env.TEMP,'lifeos-art-direction-1226');await mkdir(out,{recursive:true});
const day='2026-10-15',s=await startAuthenticatedStage();let browser;
const css=`:root:root:not([data-theme='light']){--canvas:#101218;--surface:#171a21;--surface-2:#20242d;--line:#2c3340;--control-line:#7c8798;--ink:#e9edf4;--ink-2:#aab4c3;--accent:#bfd1fb;--on-accent:#131923;--focus:#bfd1fb;--lifeos-glass-float:rgb(24 31 44 / 90%);--lifeos-glass-nav-ink:#e9edf4;--lifeos-glass-float-solid:#1b222e}:root:root[data-theme='light']{--canvas:#f1f3f7;--surface:#fff;--surface-2:#edf0f5;--line:#d5dce7;--control-line:#6c7788;--ink:#18202c;--ink-2:#536071;--accent:#365894;--on-accent:#fff;--focus:#365894;--lifeos-glass-float:rgb(246 249 254 / 90%);--lifeos-glass-nav-ink:#283c50;--lifeos-glass-float-solid:#edf2f9}`;
try{
 await s.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,grams,kcal,protein,carbs,fat,fibre,revision,modified,app) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').bind('00000000-0000-4000-8000-000000000701',day,day+'T13:00:00Z','Piatto sintetico, pasta pollo e verdure',450,2346,138,313,84.6,26.8,1,1,JSON.stringify({nutrientValues:{magnesium:60,potassium:150}})).run();
 await s.DB.prepare('INSERT INTO web_settings VALUES(?,?,?)').bind('nutrition-targets',JSON.stringify({calories:3300,protein:135,carbohydrate:444,fat:110,fibre:30}),1).run();
 await s.DB.prepare("INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(602,'Stipendio',1800,'2026-10-10','Trade Republic','Eseguito','Entrata')").run();await s.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',602,'salary','Stipendio','manual',1)").run();
 browser=await chromium.launch({channel:'chrome',headless:true});
 for(const colorScheme of ['dark','light'])for(const width of [375,1440]){
  const p=await browser.newPage({viewport:{width,height:900},colorScheme,reducedMotion:'reduce'});await s.authorize(p);await p.clock.setFixedTime(new Date(day+'T12:00:00Z'));await p.goto(s.url+(width<768?'/?mobileNav=1#nutrition':'/#nutrition'));await p.getByLabel('Giorno',{exact:true}).fill(day);await p.locator('[data-diary-entry]').first().waitFor();await p.waitForFunction(()=>document.querySelector('.nutrition-macros--balanced'));
  await p.screenshot({path:join(out,`current-${colorScheme}-${width}.png`)});const style=await p.addStyleTag({content:css});await p.screenshot({path:join(out,`graphite-${colorScheme}-${width}.png`)});await style.evaluate(e=>e.remove());await p.close();
 }
 console.log(out);
}finally{await browser?.close();await s.close()}
