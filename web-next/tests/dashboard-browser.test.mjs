import { navLink } from './helpers/navigation.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startLocal} from '../../backend/finance-catalog/local/server.mjs';

test('dashboard uses canonical cards, habit check draws on confirmed write and unavailable nutrition is not shown as zero',async()=>{const app=await startLocal();let browser;try{
 browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:320,height:780},colorScheme:'dark'});page.setDefaultTimeout(5000);await page.goto(app.url);await navLink(page, 'Dashboard');await page.getByLabel('Giorno',{exact:true}).fill('2026-10-05');await page.getByRole('button',{name:'Allenamento',exact:true}).waitFor();await page.getByRole('button',{name:'Allenamento',exact:true}).click();await page.getByRole('button',{name:'Allenamento',exact:true,pressed:true}).waitFor();assert.equal((await app.DB.prepare("SELECT count(*) n FROM os_routine_checks WHERE day='2026-10-05'").first()).n,1);assert.equal(await page.locator('.habit-check--drawn').count(),1);await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.habit-check--drawn svg').evaluate(e=>getComputedStyle(e).animationName),'none');
 await app.DB.prepare("INSERT INTO web_settings VALUES('nutrition-targets','{bad',1)").run();await page.getByRole('button',{name:'Aggiorna',exact:true}).click();await page.getByText('Nutrizione non disponibile',{exact:true}).waitFor();assert.equal(await page.locator('[data-dashboard-metric="calories"] .odometer').count(),0);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }finally{await browser?.close();await app.close()}});
