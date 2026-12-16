import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const page = readFileSync(process.argv[2], 'utf8');
const catalog = JSON.parse(readFileSync('native-next/Resources/portions110.json'));
const foods = JSON.parse(readFileSync('native-next/Resources/base-foods.json'));
for (const [,attrs,body] of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if (!/json|module/.test(attrs)) new vm.Script(body);
}
const ctx = vm.createContext({n98:{},nb:{},renderNutrition(){}});
const code = page.slice(page.indexOf('/* FOOD-PORTIONS-110 */'),page.indexOf('function n98Select(id)'));
const click = page.split('\n').find(x=>x.includes('if ((x = d("[data-n98-unit]")))'));
vm.runInContext(page.match(/const n98IsSup = .*/)[0] + '\n' + code +
  '\nfunction choose(unit){let x;const d=()=>({dataset:{n98Unit:unit}});'+click+'}',ctx);
let count=0;
for(const [id,row] of Object.entries(catalog)){
  const food=foods.find(f=>f.id===id);
  assert.equal(food.name,row.name);
  const f={id,name:food.name,basis:'g',family:food.family,kcal:100,protein:10};
  assert.equal(ctx.pieces110(f).length,row.pieces.length);
  assert.equal(ctx.n98Amount(f,67,'g').base,67);
  assert.equal(ctx.pieces110({...f,id:'personal-1'}).length,0);
  assert.equal(ctx.pieces110({...f,basis:'ml'}).length,0);
  assert.equal(ctx.pieces110({...f,family:'supplement'}).length,0);
  for(const p of row.pieces){
    ctx.nb.foods=[f];ctx.n98={sel:id,qty:100,unit:'g'};
    ctx.choose(p.name);assert.equal(ctx.n98.qty,1);
    ctx.n98.qty='2,5';
    const r=ctx.n98Amount(f,2.5,p.name);
    assert.equal(r.base,p.grams*2.5);
    assert.equal(r.kcal,Math.round(r.base*10)/10);
    ctx.choose('g');assert.equal(ctx.n98.qty,Math.round(r.base*100)/100);
    count++;
  }
}
assert.equal(ctx.n98Amount({app:{pieces:[{name:'custom',grams:40}]}},3,'custom').base,120);
assert.equal(count,66);
console.log(count,'servings OK, grams, decimal counts, personal recipes and supplements');
