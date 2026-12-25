import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('changing reduced-motion preference cancels active reorder FLIP while preserving ordinary preview and drop semantics', async()=>{
	const s=await startLocal();let browser;
	try{
		await s.DB.prepare("INSERT INTO os_tasks(title,list_kind,status,sort_order) VALUES('Seconda prova','action','todo',2),('Terza prova','action','todo',3)").run();
		browser=await chromium.launch({channel:'chrome',headless:true});
		const p=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference'});
		await p.goto(s.url+'/#activities');
		await p.getByRole('button',{name:'Riordina attività',exact:true}).click();
		const first=p.locator('.reorder-handle[title="Trascina Attivita prova"]'),last=p.locator('.reorder-row').filter({hasText:'Terza prova'});
		const order=async()=> (await s.DB.prepare("SELECT id FROM os_tasks WHERE list_kind='action' AND status='todo' ORDER BY sort_order,id").all()).results.map(r=>r.id);
		const visible=()=>p.locator('.reorder-row .reorder-content').allTextContents();
		const current=()=>p.evaluate(()=>({reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,rows:[...document.querySelectorAll('.reorder-row')].map(e=>({label:e.textContent.trim().slice(0,40),transform:getComputedStyle(e).transform,animation:e.getAnimations().filter(a=>a.id==='reorder-flip'&&a.playState==='running').map(a=>({currentTime:a.currentTime,duration:a.effect.getTiming().duration}))}))}));
		const drag=async()=>{const a=await first.boundingBox(),b=await last.boundingBox();await p.mouse.move(a.x+a.width/2,a.y+a.height/2);await p.mouse.down();await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.locator('.reorder-row--lift').waitFor();};
		const cancel=async()=>{await p.locator('.reorder-list').dispatchEvent('pointercancel',{pointerId:1,pointerType:'mouse',isPrimary:true});await p.mouse.up();await p.locator('.reorder-row--lift').waitFor({state:'detached'});};
		const initial=await visible();await drag();
		await p.waitForFunction(()=>[...document.querySelectorAll('.reorder-row')].some(e=>e.getAnimations().some(a=>a.id==='reorder-flip'&&a.playState==='running')));
		const before=await current();assert.equal(before.reduced,false);assert.ok(before.rows.some(r=>r.animation.some(a=>a.duration===320)));
		const preview=await visible();assert.notDeepEqual(preview,initial);assert.deepEqual(await order(),[1,2,3]);
		await p.emulateMedia({reducedMotion:'reduce'});
		await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
		const reduced=await current();console.log(JSON.stringify({before,reduced}));
		assert.equal(reduced.reduced,true);
		assert.ok(reduced.rows.every(r=>r.animation.length===0&&r.transform==='none'),'active motion must stop when system opts out, not merely on future reorders');
		assert.deepEqual(await visible(),preview);assert.deepEqual(await order(),[1,2,3]);
		await cancel();assert.deepEqual(await visible(),initial);assert.deepEqual(await order(),[1,2,3]);
		await drag();const staticReduced=await current();assert.ok(staticReduced.rows.every(r=>r.animation.length===0&&r.transform==='none'));
		assert.deepEqual(await visible(),preview);await cancel();assert.deepEqual(await visible(),initial);assert.deepEqual(await order(),[1,2,3]);
		await p.emulateMedia({reducedMotion:'no-preference'});
		await p.getByRole('button',{name:'Sposta giù Attivita prova',exact:true}).press('Enter');
		await p.getByText('Modifica salvata.',{exact:true}).waitFor();assert.deepEqual(await order(),[2,1,3]);
	}finally{await browser?.close();await s.close();}
});
