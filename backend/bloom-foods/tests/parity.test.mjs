import test from 'node:test';
import assert from 'node:assert/strict';
import {env} from './sqlite-env.mjs';
import { bloomFoodsAction } from '../bloomfoods.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('Rome diary: web creation, mixed legacy phone row, inline edit and personal goals', async () => {
  const page = readFileSync(process.env.LIFEOS_PAGE || new URL('./diary-functions.js.txt',import.meta.url), 'utf8').replaceAll('\r','');
  const db = env(), day = '2026-12-21';
  const request = (action,args) => bloomFoodsAction(db,action,args);
  const ctx = vm.createContext({crypto,fd:{day},n98:{},fdLoad(){},workerRequest:request,
    hub:{goals:{doc:{micro:{magnesium:400,potassium:3000}}}}});
  if(page.includes('/* FOOD-PORTIONS-110 */')) vm.runInContext(page.slice(page.indexOf('/* FOOD-PORTIONS-110 */'),page.indexOf('function n98Amount(')),ctx);
  const bundle = page.match(/<script id="life-core">([\s\S]*?)<\/script>/);
  if (bundle) vm.runInContext(bundle[1],ctx);
  const romeParts = page.match(/^const romeParts = .*;$/m);
  if (romeParts) vm.runInContext(romeParts[0],ctx);
  if(page.includes('function fdScaleMicros')) vm.runInContext(page.match(/^function fdScaleMicros[^]*?^}/m)[0],ctx);
  for (const name of ['fdRomeIso','fdAppEntry','fdMicroValue','n98Amount','n98SaveEntry','n98Rescale','n98MicroPct']) {
    vm.runInContext(page.match(new RegExp('^(?:async )?function '+name+'\\([\\s\\S]*?^}', 'm'))[0],ctx);
  }
  for(const name of ['n98IsSup','N98_MICRO_KEYS','FD_MICRO_REF','N98_UNITS','fdNum','n98Qty']){
    vm.runInContext(page.match(new RegExp('^const '+name + (name==="n98Qty" ? " =.*\\n[^]*?^};" : ' =[\\s\\S]*?;$'),'m'))[0],ctx);
  }
  assert.equal(ctx.fdRomeIso('2026-07-14','00:15'),'2026-07-13T22:15:00.000Z');
  const food={id:'personal-mg',name:'Test',family:'supplement',basis:'g',micro:{magnesium:7600,potassium:62000}};
  const {id}=await ctx.n98SaveEntry(food,2,'capsule','00:15');
  const rows=async()=> (await request('listFoodDiaryDays',[day,day])).entries;
  const [two]=await rows();
  assert.equal(two.at,'2026-12-20T23:15:00.000Z');
  assert.equal(two.app.nutrientValues.magnesium.amount,152);
  assert.equal(two.app.nutrientValues.potassium.amount,1240);
  assert.equal(two.app.supplementQuantity,2);
  assert.equal(two.grams,null);
  two.app.nutrientValues.magnesium=152;
  two.app.nutrientValues.potassium.estimateSource='label';
  await request('saveFoodDiaryEntry',[two]);
  await ctx.n98Rescale((await rows())[0],3);
  const list=await rows();
  assert.equal(list.length,1);
  const [three]=list;
  assert.equal(three.id,id);
  assert.equal(three.app.id,id);
  assert.equal(three.app.foodID,food.id);
  assert.equal(three.app.supplementUnit,'capsule');
  assert.equal(three.app.supplementQuantity,3);
  assert.equal(three.grams,null);
  assert.equal(three.ml,null);
  assert.equal(three.app.portionGrams,undefined);
  assert.equal(three.app.nutrientValues.potassium.estimateSource,'label');
  ctx.row=three;
  assert.equal(vm.runInContext('n98Qty(row)',ctx),'3 capsule');
  for(const [key,total,pct] of [['magnesium',228,57],['potassium',1860,62]]){
    const value=ctx.n98MicroPct(list).find(v=>v.k===key);
    assert.equal(value.total,total);
    assert.equal(value.p,pct);
  }
  // Simulated NativeFoodDiarySync.row after another phone edit, canonical amounts.
  const phone={...three,modified:three.modified+1000,revision:three.revision+1,
    app:{...three.app,confirmed:true,nutrientValues:{magnesium:{amount:230},potassium:{amount:1875}}}};
  await request('saveFoodDiaryEntry',[phone]);
  const incoming=await rows();
  assert.equal(incoming.length,1);
  ctx.row=incoming[0];
  assert.equal(vm.runInContext('n98Qty(row)',ctx),'3 capsule');
  assert.equal(ctx.n98MicroPct(incoming).find(v=>v.k==='potassium').p,63);
  assert.equal((await request('saveFoodDiaryEntry',[three])).saved,false);
});
test('catalog import accepts legacy numeric and object nutrients',async()=>{
  const db=env();
  await bloomFoodsAction(db,'importFoods',[[{id:'personal-1',name:'Test',family:'supplement',supplementUnit:'capsule',calories:0,protein:0,carbohydrate:0,fat:0,nutrientValues:{magnesium:7600,potassium:{amount:62000}}}]]);
  const [food]=(await bloomFoodsAction(db,'listFoods',[])).foods;
  assert.equal(food.micro.magnesium,7600);
  assert.equal(food.micro.potassium,62000);
});
