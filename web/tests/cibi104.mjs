/* Collaudo CIBI-104 (dati finti): HTML=<app.html> SHOTS=<cartella> node tests/cibi104.mjs
   grammi senza cursore che torna indietro, «avena 63» + Invio, avviso doppioni, esporta nomi, testo per l'AI, filtri. */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const shots=process.env.SHOTS||'';if(shots)fs.mkdirSync(shots,{recursive:true});
const F=(id,name,kcal,p,c,f,extra={})=>({id,name,brand:'',family:'meal',basis:'g',kcal,protein:p,carbs:c,fat:f,fibre:1,notDeclared:false,micro:{},aliases:[],note:'',...extra});
const foods=[F('a1','Avena',372,13,60,7,{family:'grain'}),F('a2','Petto di pollo',110,23,0,1.5,{family:'poultry'}),F('a3','Pollo petto',112,23,0,2,{family:'poultry'}),
 F('a4','Succo all\'ananas',52,0.3,12,0,{family:'drink',basis:'ml'}),F('a5','Riso basmati',350,8,78,1,{family:'grain'}),F('a6','Riso',350,7,79,0.6,{family:'grain'}),F('a8','Avena',370,13,60,7,{family:'grain'}),F('a7','Yogurt greco',60,10,4,0,{family:'dairy'})];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
const errors=[],saved=[],imported=[];
const ctx=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'dark',permissions:['clipboard-read','clipboard-write']});
const page=await ctx.newPage();
page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(e.message)});
await page.route('**/*',async r=>{const q=r.request();
 if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
 const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
 const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];
 if(m==='listFoods')return r.fulfill({json:{foods}});
 if(m==='listFoodDiaryDays'||m==='listFoodDiary')return r.fulfill({json:{entries:[]}});
 if(m==='saveFoodDiaryEntry'){saved.push(args[0]);return r.fulfill({json:{saved:true,entry:args[0]}});}
 if(m==='importFoods'){imported.push(...args[0]);return r.fulfill({json:{imported:args[0].length}});}
 if(m==='getSettings')return r.fulfill({json:{doc:{},modified:1}});
 return r.fulfill({json:true});});
await page.goto('http://localhost:8123');await page.waitForTimeout(400);
await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-13',shifts:[],events:[],tasks:[],categories:[]};setView('nutrition');});
await page.waitForTimeout(800);
// 1) popup Aggiungi, ricerca con grammi
await page.evaluate(()=>{n98.view='aggiungi';renderNutrition();});
await page.waitForSelector('.n98-pop [data-n98-q]');
await page.locator('.n98-pop [data-n98-q]').click();
await page.keyboard.type('pollo 150',{delay:180});await page.waitForTimeout(300);
assert.equal(await page.locator('.n98-pop [data-n98-q]').inputValue(),'pollo 150','testo di ricerca intatto');
assert.match(await page.locator('.n98-pop .cibi-qty').innerText(),/150 g/,'grammi letti dalla ricerca');
assert((await page.locator('.n98-pop .n98-ri').count())>=2,'risultati per «pollo» anche con il numero');
if(shots)await page.screenshot({path:shots+'/ricerca-grammi.png'});
await page.keyboard.press('Enter');await page.waitForTimeout(700);
assert.equal(saved.length,1,'Invio aggiunge subito');assert.equal(saved[0].grams,150);assert.ok(['a2','a3'].includes(saved[0].app.foodID));
assert.equal(await page.evaluate(()=>document.activeElement?.matches('[data-n98-q]')),true,'si torna alla ricerca');
// 2) campo quantità: scrivere 45 lentamente (ridisegno a ogni tasto)
await page.locator('.n98-pop .n98-ri').first().click();await page.waitForSelector('.n98-pop [data-n98-qty]');
const qty=page.locator('.n98-pop [data-n98-qty]');await qty.click();await qty.press('Control+a');await page.keyboard.press('Backspace');await page.waitForTimeout(400);
await page.keyboard.type('4',{delay:0});await page.waitForTimeout(400);await page.keyboard.type('5');await page.waitForTimeout(400);await page.keyboard.type('0');await page.waitForTimeout(400);
assert.equal(await page.locator('.n98-pop [data-n98-qty]').inputValue(),'450','il cursore resta in fondo: 450, non 054');
if(shots)await page.screenshot({path:shots+'/quantita.png'});
// 3) avviso doppione nel Nuovo alimento
await page.evaluate(()=>{n98.pop=false;n98.sel=null;n98.view='alimenti';renderNutrition();});await page.waitForTimeout(300);
assert.equal(await page.locator('[data-cibi-names]').count(),1,'tasto Esporta nomi');
await page.locator('[data-cibi-names]').click();await page.waitForTimeout(300);
const clip=await page.evaluate(()=>navigator.clipboard.readText());assert.equal(clip.split('\n').length,foods.length-1,'un nome per riga, senza ripetizioni');
await page.locator('[data-n98-xsrc="dup"]').click();await page.waitForTimeout(200);
const dupRows=await page.locator('tr[data-n98-xsel]').count();assert.ok(dupRows===4,'filtro doppioni: '+dupRows);
if(shots)await page.screenshot({path:shots+'/alimenti-doppioni.png'});
await page.evaluate(()=>{nb.dialog={};nbOpen('Nuovo alimento',nbFoodForm(null),true);});
await page.locator('#nb-dialog input[name="name"]').fill('');await page.locator('#nb-dialog input[name="name"]').type('pollo di petto');
assert.match(await page.locator('#nb-dialog .cibi-warn').innerText(),/Esiste già/);
if(shots)await page.screenshot({path:shots+'/avviso-doppione.png'});
await page.locator('#nb-dialog input[name="name"]').fill('Riso integrale');await page.locator('#nb-dialog input[name="name"]').dispatchEvent('input');
assert.match(await page.locator('#nb-dialog .cibi-warn').innerText(),/Simile/);
// 4) testo per l'AI e import
const prompt=await page.evaluate(()=>hubFoodPrompt());
assert.ok(prompt.includes('Succo all\'ananas')&&prompt.includes('Petto di pollo')&&/senza|Niente marca/.test(prompt),'prompt con regole e nomi');
await page.evaluate(()=>{nbClose();nbImportDialog('foods');});
await page.fill('[data-nb-paste]',JSON.stringify([{name:'Avena',kcal:370},{name:'Mela',kcal:52},{name:'Riso rosso',kcal:350}]));
await page.click('[data-nb-paste-go]');await page.waitForTimeout(400);
assert.equal(imported.length,0,'si ferma sui simili');assert.match(await page.locator('.nb-import-out').innerText(),/Forse doppioni/);
await page.click('[data-nb-paste-go]');await page.waitForTimeout(600);
assert.deepEqual(imported.map(x=>x.name),['Mela','Riso rosso'],'Avena saltata');
if(shots)await page.screenshot({path:shots+'/import.png'});
assert.deepEqual(errors,[],'errori JS');
await browser.close();console.log('OK cibi104');
