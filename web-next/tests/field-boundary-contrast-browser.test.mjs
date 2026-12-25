import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const parse = (s) => s.match(/[\d.]+/g).map(Number);
const luminance = (c) => c.slice(0, 3).map((v) => {
	v /= 255;
	return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
	const x = luminance(parse(a)), y = luminance(parse(b));
	return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
async function geometry(locator) {
	return locator.evaluate((e) => {
		const s = getComputedStyle(e), box = e.getBoundingClientRect();
		let p = e.parentElement;
		while (p && getComputedStyle(p).backgroundColor === 'rgba(0, 0, 0, 0)') p = p.parentElement;
		return { border: s.borderTopColor, fill: s.backgroundColor, outside: getComputedStyle(p).backgroundColor,
			borderWidth: s.borderTopWidth, size: [box.width, box.height], outline: s.outlineColor,
			outlineWidth: s.outlineWidth, outlineStyle: s.outlineStyle, focused: e.matches(':focus-visible'),
			invalid: e.getAttribute('aria-invalid'), disabled: e.disabled, value: e.value, placeholder: e.placeholder };
	});
}
const cases = [
	['nutrition','Macro a mano',['Nome voce','Fibre (g)','Calorie (kcal)']],
	['activities','Nuova attività',['Titolo','Note']],
	['movements','Nuovo movimento',['Descrizione','Importo','Note']],
	['plans','Nuovo piano',['Nome piano','Importo piano']],
	['alerts','Nuova regola',['Nome regola']],
];
for (const colorScheme of ['dark','light']) {
	test('empty editable boundaries contrast with actual fill and surrounding panel (' + colorScheme + ')', async () => {
		const stage = await startAuthenticatedStage();
		let browser;
		try {
			browser = await chromium.launch({channel:'chrome',headless:true});
			for(const width of [320,375,1440,1792]) {
				const p = await browser.newPage({viewport:{width,height:812},colorScheme,reducedMotion:'reduce'});
				await stage.authorize(p);
				for(const [route,action,fields] of cases) {
					await p.goto(stage.url+'/#'+route);
					await p.getByRole('button',{name:action,exact:true}).click();
					for(const name of fields) {
						const field=p.getByLabel(name,{exact:true});
						await field.waitFor();
						const g=await geometry(field);
						console.log(JSON.stringify({colorScheme,width,route,name,g,outsideRatio:contrast(g.border,g.outside),fillRatio:contrast(g.border,g.fill)}));
						assert.equal(g.disabled,false);
						assert.equal(g.value,'');
						assert.equal(g.placeholder,'');
						assert.equal(g.borderWidth,'1px');
						assert.ok(g.size[0]>=44&&g.size[1]>=44);
						assert.ok(contrast(g.border,g.outside)>=3,'editable region boundary must contrast with actual surrounding surface');
						assert.ok(contrast(g.border,g.fill)>=3,'boundary also contrasts with actual field fill');
						await field.focus();
						const f=await geometry(field);
						assert.deepEqual(f.size,g.size);
						assert.equal(f.focused,true);
						assert.equal(f.outlineStyle,'solid');
						assert.equal(f.outlineWidth,'2px');
						assert.ok(contrast(f.outline,f.outside)>=3);
					}
					const panel=await p.locator('main .panel').first().evaluate(e=>getComputedStyle(e).borderTopColor);
					assert.equal(panel,colorScheme==='dark'?'rgb(31, 31, 31)':'rgb(221, 221, 221)');
					if (route==='nutrition') {
						const protein=p.getByLabel('Proteine (g)',{exact:true}), save=p.getByRole('button',{name:'Registra macro',exact:true});
						await protein.fill('-1');
						const e=await geometry(protein);
						assert.equal(e.invalid,'true');
						assert.ok(contrast(e.border,e.outside)>=3);
						assert.equal(await save.isDisabled(),true);
						assert.equal(await save.evaluate(el=>getComputedStyle(el).borderTopColor),panel);
						assert.equal(await protein.evaluate(el=>(el.getAttribute('aria-describedby')??'').split(' ').some(id=>document.getElementById(id)?.textContent?.includes('Inserisci un valore'))),true);
						// Check CSS inactive exception directly on this actual field without
						// forcing application state or writing any ordinary or private data.
						const inactive=await protein.evaluate(el=>{el.disabled=true;return {border:getComputedStyle(el).borderTopColor,width:getComputedStyle(el).borderTopWidth};});
						assert.deepEqual(inactive,{border:panel,width:'1px'});
					}
					assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
				}
				await p.close();
			}
		} finally { await browser?.close(); await stage.close(); }
	});
}
