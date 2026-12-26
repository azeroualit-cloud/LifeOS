import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startAuthenticatedStage} from './helpers/authenticated-stage.mjs';

test('Activities prioritizes an existing task before optional layout configuration',async()=>{const s=await startAuthenticatedStage();let browser;try{browser=await chromium.launch({channel:'chrome',headless:true});const p=await browser.newPage({viewport:{width:375,height:812}, reducedMotion:'reduce'});await s.authorize(p);await p.goto(s.url+'/#activities');const task=p.locator('.task-row').first();await task.waitFor();const preferences=p.getByText('Personalizza vista',{exact:true});await preferences.waitFor();assert.ok((await task.boundingBox()).y+(await task.boundingBox()).height<(await preferences.boundingBox()).y,'Task management belongs before optional display settings');await preferences.click();await p.getByLabel('Densità vista').waitFor();await p.close();}finally{await browser?.close();await s.close()}});
