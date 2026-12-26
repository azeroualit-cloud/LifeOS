import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium,webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const near=(a,b)=>Math.abs(a-b)<.35;
const right=box=>box[0]+box[2];
const bottom=box=>box[1]+box[3];
async function metrics(locator){return locator.evaluate(e=>{const r=e.getBoundingClientRect(),q=document.createRange();q.selectNodeContents(e);const t=q.getBoundingClientRect(),s=getComputedStyle(e);return {box:[r.x,r.y,r.width,r.height],inset:t.left-r.left,right:r.right-t.right,align:s.textAlign,padding:s.paddingInlineStart,border:s.borderInlineStartWidth,pressed:e.getAttribute('aria-pressed'),text:e.textContent.trim()};});}
async function settle(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
async function grouped(nav,button,link){
	const heading=nav.locator('.sidebar-heading'),brand=heading.locator('.brand');
	assert.equal(await heading.locator('.finance-privacy-toggle').count(),1);
	const [h,b,l,u]=await Promise.all([heading,brand,link,button].map(metrics));
	assert.ok(u.box[2]>=44 && u.box[3]>=44);
	assert.equal(u.align,'center');
	assert.ok(u.inset>=0 && u.right>=0 && near(u.inset,u.right),'centered text fits without clipping');
	assert.ok(u.box[0]>=h.box[0] && right(u.box)<=right(h.box)+.35 && u.box[1]>=h.box[1] && bottom(u.box)<=bottom(h.box)+.35,'button contained by heading');
	assert.ok(right(b.box)<=u.box[0]+.35 || bottom(b.box)<=u.box[1]+.35,'brand and privacy control do not overlap');
	assert.ok(bottom(h.box)<=l.box[1]+.35,'heading does not overlap navigation');
	assert.ok(near(right(h.box),right(l.box)) && near(right(u.box),right(h.box)),'heading and link trailing edge aligned');
	return {link:l.box,brand:b.box,button:u};
}
async function toggle(button,pressed,key='Enter'){
	await button.press(key);
	assert.equal(await button.getAttribute('aria-pressed'),String(pressed));
	assert.equal(await button.evaluate(e=>document.activeElement===e),true);
	assert.equal(await button.textContent(),pressed?'Mostra \u20ac':'Nascondi \u20ac');
}
for(const [engine,browserType] of [['chromium',chromium],['webkit',webkit]]) test('desktop grouped and flat privacy alignment, mobile presentation and keyboard toggling ('+engine+')',async()=>{
	const s=await startAuthenticatedStage();let browser;
	try{
		browser=await browserType.launch(engine==='chromium'?{channel:'chrome',headless:true}:{headless:true});
		for(const colorScheme of ['light','dark']){
			const p=await browser.newPage({viewport:{width:768,height:900},colorScheme,reducedMotion:'reduce'});
			await s.authorize(p);await p.goto(s.url+'/?mobileNav=legacy#dashboard');await p.locator('main h1').waitFor();
			const nav=p.getByRole('navigation'),button=nav.getByRole('button',{name:'Nascondi importi'}),link=nav.getByRole('link',{name:'Dashboard',exact:true});
			for(const width of [768,1024,1440,1920]){
				await p.setViewportSize({width,height:900});await settle(p);
				const before=await grouped(nav,button,link);
				console.log(JSON.stringify({engine,colorScheme,width,grouped:before}));
				assert.equal(before.button.pressed,'false');assert.equal(before.button.text,'Nascondi \u20ac');
				await toggle(button,true);
				const hidden=await grouped(nav,button,link);
				assert.deepEqual(hidden.link,before.link);assert.deepEqual(hidden.brand,before.brand);
				await toggle(button,false,'Space');
			}
			await p.setViewportSize({width:393,height:900});await settle(p);
			const mobile=await metrics(button);console.log(JSON.stringify({engine,colorScheme,mobile}));
			assert.equal(mobile.align,'center');assert.equal(mobile.padding,'16px');
			assert.ok(near(mobile.box[2],91.765625));assert.ok(near(mobile.box[3],54.59375));assert.ok(near(mobile.inset,17));
			await toggle(button,true);
			const hiddenMobile=await metrics(button);
			assert.equal(hiddenMobile.pressed,'true');assert.equal(hiddenMobile.text,'Mostra \u20ac');assert.equal(hiddenMobile.align,'center');
			assert.ok(near(hiddenMobile.box[2],77.453125));assert.ok(near(hiddenMobile.box[3],54.59375));assert.ok(near(hiddenMobile.inset,17));
			await toggle(button,false);
			await p.goto(s.url+'/?sidebar=0&mobileNav=legacy#dashboard');await p.locator('main h1').waitFor();
			for(const width of [768,1024,1440,1920]){
				await p.setViewportSize({width,height:900});await settle(p);
				assert.equal(await nav.locator(':scope > .finance-privacy-toggle').count(),1);
				const l=await metrics(link),before=await metrics(button);
				console.log(JSON.stringify({engine,colorScheme,width,flat:{link:l,button:before}}));
				assert.ok(near(before.box[0],l.box[0]) && near(before.box[2],l.box[2]) && before.box[3]>=44);
				assert.equal(before.align,'start');
				assert.ok(near(before.inset,l.inset),'desktop action uses same actual inline text gutter as navigation links');
				assert.equal(before.pressed,'false');assert.equal(before.text,'Nascondi \u20ac');assert.ok(before.right>=0);
				await toggle(button,true);
				const hidden=await metrics(button);
				assert.deepEqual(hidden.box,before.box);assert.ok(near(hidden.inset,l.inset));assert.ok(hidden.right>=0);
				assert.deepEqual((await metrics(link)).box,l.box);
				await toggle(button,false);
			}
			await p.close();
		}
	}finally{await browser?.close();await s.close();}
});
