import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium,webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const near=(a,b)=>Math.abs(a-b)<.6;
const long='Q'.repeat(160);
async function measure(page){return page.evaluate(()=>{const first=[...document.querySelectorAll('.task-copy strong')].find(e=>e.textContent==='Merenda'),panel=first.closest('.panel'),rows=[...panel.querySelectorAll('.task-copy')].map(e=>{const r=e.closest('.swipe-surface'),s=r.querySelector(':scope > small'),a=r.querySelector('.task-actions'),rb=r.getBoundingClientRect(),box=x=>{const t=x.getBoundingClientRect();return {left:t.left-rb.left,right:t.right-rb.left,top:t.top-rb.top,bottom:t.bottom-rb.top,width:t.width,height:t.height};};const range=document.createRange();range.selectNodeContents(e.querySelector('strong'));const cb=e.getBoundingClientRect();const fragments=[...range.getClientRects()].filter(t=>t.width&&t.height).map(t=>({left:t.left-cb.left,right:t.right-cb.left,top:t.top-cb.top,bottom:t.bottom-cb.top}));return{title:e.querySelector('strong').textContent,status:s.textContent,width:rb.width,copy:box(e),statusBox:box(s),actions:box(a),buttons:[...a.querySelectorAll('button')].map(box),fragments,clip:getComputedStyle(r.closest('.swipe-gesture')).overflowX};});return{panelWidth:panel.getBoundingClientRect().width,columns:getComputedStyle(panel.parentElement).gridTemplateColumns.split(' ').filter(x=>parseFloat(x)>0).length,rows,rootWidth:document.documentElement.scrollWidth,viewport:innerWidth};});}
function verify(g,engine,scope){
	assert.equal(g.rows.length,5);const ref=g.rows[0],narrow=ref.width<32*14;console.log(JSON.stringify({engine,scope,card:g.panelWidth,row:ref.width,narrow,columns:g.columns,rows:g.rows.map(r=>({name:r.title.slice(0,15),status:r.status,statusLeft:r.statusBox.left,actionLeft:r.actions.left,actionTop:r.actions.top,copyBottom:r.copy.bottom}))}));
	assert.equal(g.rootWidth,g.viewport);
	for(const r of g.rows){
		assert.ok(near(r.width,ref.width));assert.ok(near(r.copy.left,ref.copy.left));assert.ok(near(r.statusBox.left,ref.statusBox.left),'all sibling status cells share a column');assert.ok(near(r.actions.left,ref.actions.left),'all sibling action clusters align');
		assert.ok(r.copy.right<=r.statusBox.left+.6);assert.ok(r.actions.right<=r.width+.6);assert.ok(r.fragments.every(f=>f.left>=-.6&&f.right<=r.copy.width+.6));assert.equal(r.clip,'clip');
		if(narrow)assert.ok(r.actions.top>=Math.max(r.copy.bottom,r.statusBox.bottom)+9,'same two-line template for every sibling at narrow card width');
		else {assert.ok(near(r.actions.top,r.copy.top),'same one-line template at wide card width');assert.ok(r.statusBox.right<=r.actions.left+.6);}
		assert.equal(r.buttons.length,3);for(const b of r.buttons)assert.ok(b.width>=44&&b.height>=44&&b.left>=-.6&&b.right<=r.width+.6);
	}
}
for(const [engine,browserType] of [['chromium',chromium],['webkit',webkit]])test('task siblings use one responsive shared row grid based on actual card width ('+engine+')',async()=>{
	const s=await startAuthenticatedStage();let browser;
	try{await s.DB.batch([s.DB.prepare("INSERT INTO os_categories(key,label,position) VALUES('fixture-third','Terzo gruppo',2),('fixture-fourth','Quarto gruppo',3)"),s.DB.prepare("INSERT INTO os_tasks(title,list_kind,status,section_status,sort_order) VALUES('Merenda','action','waiting','waiting',3),('Tè','action','todo','todo',4),('Cereale','action','done','todo',5),(?,'action','todo','todo',6)").bind(long)]);browser=await browserType.launch(engine==='chromium'?{channel:'chrome',headless:true}:{headless:true});const p=await browser.newPage({viewport:{width:412,height:900},colorScheme:'light',reducedMotion:'reduce'});await s.authorize(p);await p.goto(s.url+'/#activities');await p.getByRole('button',{name:'Completa Merenda',exact:true}).waitFor();
		for(const width of [412,320,360,375,393,430,513,514,515,768,1024,1440,1602,1920]){await p.setViewportSize({width,height:900});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const g=await measure(p);verify(g,engine,'auto '+width);if(width===1920)assert.equal(g.columns,4);if([513,514,515].includes(width))assert.ok(near(g.rows[0].width,448+(width-514)));}
		await p.setViewportSize({width:1920,height:900});
		for(const cols of ['1','2','3','auto']){
			await p.getByText('Personalizza vista',{exact:true}).click();const field=p.getByLabel('Colonne Categorie attività',{exact:true});await field.selectOption(cols);await p.getByRole('button',{name:'Salva vista',exact:true}).click();await p.getByText('Configurazione salvata.',{exact:true}).waitFor();await p.getByText('Personalizza vista',{exact:true}).click();const g=await measure(p);assert.equal(g.columns,cols==='auto'?4:Number(cols));verify(g,engine,'saved '+cols);
		}
		await p.setViewportSize({width:412,height:900});const action=p.getByRole('button',{name:'Completa Merenda',exact:true});await action.press('Enter');await p.getByRole('button',{name:'Riapri Merenda',exact:true}).waitFor();assert.equal((await s.DB.prepare("SELECT status FROM os_tasks WHERE title='Merenda'").first()).status,'done');await p.getByRole('button',{name:'Riapri Merenda',exact:true}).press('Enter');await action.waitFor();assert.equal((await s.DB.prepare("SELECT status FROM os_tasks WHERE title='Merenda'").first()).status,'waiting');verify(await measure(p),engine,'status updated');
		await p.close();
	}finally{await browser?.close();await s.close();}
});

test('task row template remains aligned at actual Chromium 200 percent zoom',async()=>{
	const s=await startAuthenticatedStage();let context;const {mkdtemp}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
	try{await s.DB.batch([s.DB.prepare("INSERT INTO os_categories(key,label,position) VALUES('fixture-third','Terzo gruppo',2),('fixture-fourth','Quarto gruppo',3)"),s.DB.prepare("INSERT INTO os_tasks(title,list_kind,status,section_status,sort_order) VALUES('Merenda','action','waiting','waiting',3),('Tè','action','todo','todo',4),('Cereale','action','done','todo',5),(?,'action','todo','todo',6)").bind(long)]);context=await chromium.launchPersistentContext(await mkdtemp(join(tmpdir(),'lifeos-task-grid-zoom-')),{channel:'chrome',headless:true,viewport:{width:1280,height:900},colorScheme:'light',reducedMotion:'reduce'});const p=context.pages()[0]||await context.newPage();await p.goto('chrome://settings/appearance');await p.locator('#zoomLevel').selectOption('2');await s.authorize(p);await p.goto(s.url+'/#activities');await p.getByRole('button',{name:'Completa Merenda',exact:true}).waitFor();await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.ok(await p.evaluate(()=>innerWidth)<=640);verify(await measure(p),'chromium','actual 200% zoom');
	}finally{await context?.close();await s.close();}
});
