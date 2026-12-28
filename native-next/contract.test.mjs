import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import worker from '../backend/production/worker.mjs';
import { startStageWorker } from '../backend/finance-catalog/local/stage-worker.mjs';
import { initializeLegacySyntheticDB } from '../backend/finance-catalog/local/schema.mjs';
import { applySyntheticMigrations } from '../backend/finance-catalog/local/migrate-synthetic.mjs';
import { readLegacyMigrationSource } from '../backend/finance-catalog/infrastructure/legacy-source.mjs';
import { applyLegacyImport } from '../backend/finance-catalog/application/import-legacy.mjs';
import { readCatalog } from '../backend/finance-catalog/infrastructure/read.mjs';
import { readLegacyBudgetSource, applyBudgetMigration } from '../backend/finance-budget/application/migrate.mjs';
import { seedDurablePurposeManifest } from '../backend/finance-purpose/durable-manifest.mjs';
import { runBudgetRollover } from '../backend/finance-budget/application/rollover-fence.mjs';
import { createTransaction } from '../backend/finance-ledger/application/create.mjs';
import { romeDay } from '../backend/common/civil-date.mjs';

test('iOS cookie, habits, future diary, scoped finance, plans, allocations, transfers and conflicts through the production adapter', async t => {
  const origin = 'https://native.invalid', dataset = randomUUID(), principal = 'nas:' + dataset;
  const stage = await startStageWorker({ seed: async db => {
    await initializeLegacySyntheticDB(db);
    await applySyntheticMigrations(db, { through: '033-budget-rollover-fence' });
    assert.equal((await applyLegacyImport(db, principal, await readLegacyMigrationSource(db))).status, 'applied');
    await db.batch([
      db.prepare('DROP TABLE lifeos_stage_identity'),
      db.prepare('CREATE TABLE lifeos_release_identity(id TEXT PRIMARY KEY,kind TEXT NOT NULL,principal TEXT NOT NULL)'),
      db.prepare('INSERT INTO lifeos_release_identity VALUES(?,?,?)').bind(dataset, 'production', principal)
    ]);
  }});
  t.after(() => stage.close());
  const DB = stage.DB;
  if (!(await readCatalog(DB,principal)).categories.some(c=>c.kind==='transfer')) {
    await DB.batch([
      DB.prepare("INSERT INTO finance_category_groups_v2(account_id,id,name,sort_order) VALUES(?,'test-transfer-group','Transfers',15)").bind(principal),
      DB.prepare("INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind,sort_order) VALUES(?,'test-transfer','test-transfer-group','Transfer','transfer','transfer',1)").bind(principal)
    ]);
  }
  const catalog = await readCatalog(DB, principal);
  const id = name => catalog.categories.find(c => c.name === name).id;
  await applyBudgetMigration(DB, principal, await readLegacyBudgetSource(DB), catalog, {
    roles: [{ categoryId:id('Affitto'), role:'rent' }, { categoryId:id('Stipendio'), role:'salary' }], confirmed:true
  });
  await seedDurablePurposeManifest(DB, principal, catalog.revision, [
    {sourceId:id('Benzina'), disposition:'purpose', purposeId:'transport-fuel'},
    {sourceId:id('Affitto'), disposition:'purpose', purposeId:'home-rent'}
  ]);
  const previous = new Date(romeDay().slice(0,7)+'-01T12:00:00Z');
  previous.setUTCDate(0);
  const date = previous.toISOString().slice(0,10);
  const created = await createTransaction(DB,principal,{
    requestId:randomUUID(), expectedRevision:catalog.revision, type:'Spesa', account:'Trade Republic',
    name:'Synthetic expense',date,amountCents:5000,categoryId:id('Benzina'),budgetTreatment:'ordinary'
  },'single-principal',date);
  assert.equal(created.status,'applied');
  await runBudgetRollover(DB, principal, 'single-principal', previous);
  await runBudgetRollover(DB, principal, 'single-principal', new Date());
  const env = { DB, LIFEOS_RELEASE_MODE:'production', LIFEOS_DATASET_ID:dataset, DATASET_PRINCIPAL:principal,
    LIFEOS_ALLOWED_ORIGINS:JSON.stringify([origin]), LIFEOS_RELEASE_ACCESS:'normal', APP_PASSWORD:stage.password,
    AUTH_LIMITER:{async limit(){return {success:true}}}, LIFEOS_EXACT_ALLOCATION_WRITES:'enabled-v1',
    LIFEOS_FLEXIBLE_HABITS:'enabled-v1', LIFEOS_FINANCE_FOUNDATION:'enabled-v1' };
  let cookie = '', scope = '';
  const call = (path, body, bindings=env) => worker.fetch(new Request(origin+path,{
    method:body ? 'POST':'GET', headers:{cookie,...(scope ? {'x-lifeos-scope':scope}:{}),...(body ? {origin,'content-type':'application/json','x-lifeos-plans-version':'2'}:{})},
    body:JSON.stringify(body)
  }),bindings);
  const login = {user:'nas',password:stage.password};
  assert.equal((await call('/auth/login',login,{...env,DB:undefined})).status,503);
  assert.equal((await call('/auth/login',{...login,password:'invalid'})).status,401);
  const auth = await call('/auth/login',login);
  assert.equal(auth.status,200);
  assert.match(auth.headers.get('set-cookie'),/^liquidita_session=.*; Secure; HttpOnly/);
  cookie = auth.headers.get('set-cookie').split(';')[0];
  const json = async (path,body) => {
    const response = await call(path,body);
    assert.equal(response.status,200,path);
    assert.equal(response.headers.get('x-lifeos-data-source'),'shared');
    const data = await response.json();
    if(path.startsWith('/api/v2/finance/')) {
      assert.ok(data.clientScope);
      assert.equal(data.clientScope,response.headers.get('x-lifeos-verified-scope'));
    }
    return data;
  };
  const flex = '/api/v2/habits/flexible';
  const habits = await json(flex);
  assert.equal(habits.day,habits.activeDay);
  scope = habits.clientScope;
  const base = {id:randomUUID(),day:habits.day};
  const configuration = {name:'Synthetic',intervalDays:7,firstDueDay:base.day};
  const create = {...base,...configuration,type:'create',requestId:randomUUID()};
  const writeHabit = async body => {
    const response = await call(flex,body);
    assert.equal(response.status,200,body.type);
    assert.equal(response.headers.get('x-lifeos-verified-scope'),scope);
    assert.deepEqual(await response.json(),{status:'applied',id:base.id});
  };
  await writeHabit(create);
  await writeHabit(create);
  const current = async () => (await json(flex)).habits.find(h=>h.id===base.id);
  const change = async (type,extra={}) => ({...base,type,expectedToken:(await current()).token,requestId:randomUUID(),...extra});
  const oldHabit = await change('complete');
  await writeHabit(await change('update',{...configuration,intervalDays:9}));
  assert.equal((await call(flex,oldHabit)).status,409);
  await writeHabit(await change('complete'));
  assert.equal((await current()).daysUntil,9);
  await writeHabit(await change('undo'));
  assert.equal((await current()).completedToday,false);
  await writeHabit(await change('archive'));
  assert.equal(await current(),undefined);
  scope = '';
  const fixture = JSON.parse(await readFile(new URL('./Tests/Fixtures/diary-capsules.json',import.meta.url)));
  const entry = {...fixture.entries[0],day:'2035-01-02',at:'2035-01-01T23:15:00.000Z',modified:Date.now()};
  const save = row => json('/api/saveFoodDiaryEntry',[row]);
  const saved = await save(entry);
  assert.equal(saved.saved,true);
  const stale = await save({...entry,expectRevision:saved.entry.revision+1,modified:entry.modified+1});
  assert.equal(stale.saved,false);
  const day = await json('/api/v2/nutrition/day?day='+entry.day);
  assert.equal(day.entries[0].quantity,2);
  assert.equal(day.nutrients.find(n=>n.key==='magnesium').amount,70);
  const period = await json('/api/v2/nutrition/period?from=2035-01-01&to=2035-01-02');
  assert.equal(period.days[1].nutrients.magnesium,70);
  const month = romeDay().slice(0,7);
  const report = await json('/api/v2/finance/purpose-period?count=3&last='+month);
  assert.equal(report.months.at(-1).month,month);
  assert.equal(report.version,1);
  const budget = await json('/api/v2/finance/budget-corrected?month='+month);
  assert.ok(Number.isInteger(budget.adjustmentCents));
  assert.equal(budget.budget.month,month);
  assert.equal(typeof budget.budget.complete,'boolean');
  for(const key of ['committedCents','spentCents']) assert.ok(Number.isInteger(budget.budget[key]));
  assert.equal(report.months.at(-2).leaves.find(r=>r.id==='transport-fuel').sources[0].categoryId,id('Benzina'));
  const ledger = await json('/api/v2/finance/movements?from='+date+'&to='+month+'-01');
  const old = ledger.rows.find(r=>r.row===created.rowIds[0]);
  assert.ok(old.closedCorrectionEligible && old.historicalWriteBlocked);
  assert.equal(old.amountCents,-5000);
  scope = ledger.clientScope;
  const draft = {requestId:randomUUID(), row:old.row, expectedToken:old.versionToken, expectedRevision:ledger.revision,
    date,amountCents:5400,settlement:{savingsCents:0,allocations:[{month,cents:400}]}};
  const route = '/api/v2/finance/movements/correction/';
  scope = 'wrong-synthetic-scope';
  assert.equal((await call(route+'preview',draft)).status,403);
  scope = ledger.clientScope;
  const preview = await json(route+'preview',draft);
  assert.equal(preview.deltaCents,400);
  assert.deepEqual(preview.settlement,draft.settlement);
  const apply = () => call(route+'apply',{...draft,previewToken:preview.token});
  for (let i=0;i<2;i++) {
    const response = await apply();
    assert.equal(response.status,200);
    assert.equal(response.headers.get('x-lifeos-verified-scope'),scope);
    const receipt = await response.json();
    assert.equal(receipt.status,'applied');
    assert.equal(receipt.row,old.row);
  }
  const staleDraft = {...draft,requestId:randomUUID()};
  assert.equal((await call(route+'preview',staleDraft)).status,409);
  scope = '';
  assert.equal((await json('/api/v2/finance/budget-corrected?month='+month)).adjustmentCents,budget.adjustmentCents+400);
  const plansPath = '/api/v2/finance/plans';
  const readPlans = () => json(plansPath+'?month='+month);
  const plans = await readPlans();
  scope = plans.clientScope;
  const post = async (path, body) => {
    const response = await call(path,body);
    assert.equal(response.status,200,path);
    assert.equal(response.headers.get('x-lifeos-verified-scope'),scope);
    const reply = await response.json();
    assert.equal(reply.status,'applied');
    return reply;
  };
  const makePlan = (state,kind) => ({requestId:randomUUID(),expectedRevision:state.revision,catalogRevision:state.catalogRevision,
    command:{type:'create',kind,name:'Synthetic '+kind,categoryId:id('Benzina'),amountCents:1200,startMonth:month,intervalMonths:kind==='fixed'?3:1}});
  for(const kind of ['fixed','fund','estimated']) {
    const draft = makePlan(await readPlans(),kind);
    const result = await post(plansPath,draft);
    assert.equal(result.planId,draft.requestId);
    assert.ok(result.revision>draft.expectedRevision);
    assert.equal((await post(plansPath,draft)).planId,result.planId);
    assert.equal((await readPlans()).plans.find(p=>p.id===result.planId).kind,kind);
  }
  assert.equal((await call(plansPath,makePlan(plans,'fund'))).status,409);
  assert.ok(plans.purposeFilter.leaves.some(l=>l.sourceIds.includes(id('Benzina'))));
  assert.ok(plans.catalog.categories.some(c=>c.kind==='transfer' && !c.archived));
  assert.ok(plans.catalog.groups.length>0);
  const createPath = '/api/v2/finance/movements/create';
  const next = new Date(month+'-01T12:00:00Z');
  next.setUTCMonth(next.getUTCMonth()+1);
  const later = next.toISOString().slice(0,7);
  const fresh = await json('/api/v2/finance/movements?from='+date+'&to='+month+'-01');
  const corrected = fresh.rows.find(r=>r.row===old.row);
  const forward = {requestId:randomUUID(),row:old.row,expectedToken:corrected.versionToken,expectedRevision:fresh.revision,
    date:romeDay(),amountCents:5600,settlement:{savingsCents:0,allocations:[{month,cents:-2001},{month:later,cents:-3399}]}};
  const forwardQuote = await json(route+'preview',forward);
  assert.equal(forwardQuote.deltaCents,-5400);
  assert.deepEqual(forwardQuote.openChanges,[{month,cents:5600}]);
  assert.deepEqual(forwardQuote.settlement,forward.settlement);
  const forwardApply = await post(route+'apply',{...forward,previewToken:forwardQuote.token});
  assert.equal(forwardApply.row,old.row);
  const example = {requestId:randomUUID(),expectedRevision:plans.catalogRevision,type:'Spesa',account:'Trade Republic',
    name:'Unequal',categoryId:id('Benzina'),date:romeDay(),amountCents:5000,budgetTreatment:'recovery',
    expenseRoutingVersion:1,expenseDestination:'ordinary',months:1,note:'',includedInSnapshot:false,
    recoveryMonths:[month,later],recoveryAmountCents:4700,recoveryAllocations:[{month,cents:1001},{month:later,cents:3699}]};
  assert.equal((await call(createPath,{...example,recoveryAmountCents:4699})).status,400);
  const params = new URLSearchParams({preview:'1',competenceMonths:'1'});
  for(const key of ['categoryId','amountCents','date','expectedRevision','expenseDestination','budgetTreatment','recoveryAmountCents','recoveryAllocations','recoveryMonths']) {
    params.set(key,Array.isArray(example[key]) ? JSON.stringify(example[key]) : String(example[key]));
  }
  const quote = await json('/api/v2/finance/expense-routing?'+params);
  assert.equal(quote.manualAllocationWrites,true);
  for (const [key,value] of Object.entries({version:1,destination:'ordinary',budgetTreatment:'recovery',
      cashDate:example.date,cashCents:5000,budgetCents:4700,catalogRevision:example.expectedRevision})) {
    assert.equal(quote.preview[key],value,key);
  }
  assert.equal((await call(createPath,example,{...env,LIFEOS_EXACT_ALLOCATION_WRITES:undefined})).ok,false);
  assert.deepEqual(quote.preview.budgetRows,example.recoveryAllocations);
  assert.equal(quote.preview.fromSavingsCents,300);
  const split = await post(createPath,example);
  assert.equal(split.rowIds.length,1);
  assert.deepEqual((await post(createPath,example)).rowIds,split.rowIds);
  const transfer = {requestId:randomUUID(),expectedRevision:plans.catalogRevision,type:'Trasferimento',account:'Revolut',
    counterpart:'Trade Republic',name:'Transfer',date:romeDay(),amountCents:1500,categoryId:catalog.categories.find(c=>c.kind==='transfer').id};
  const transferLedger = await json('/api/v2/finance/movements?from='+romeDay()+'&to='+later+'-01');
  assert.equal(transferLedger.revision,plans.catalogRevision);
  assert.equal((await call(createPath,{...transfer,account:'Trade Republic',counterpart:'Revolut'})).status,400);
  const moved = await post(createPath,transfer);
  assert.equal(moved.rowIds.length,2);
  assert.deepEqual((await post(createPath,transfer)).rowIds,moved.rowIds);
  for (const kind of ['fund','estimated']) {
    const plan = (await readPlans()).plans.find(p=>p.name==='Synthetic '+kind);
    const utility = kind==='estimated';
    const payment = {planId:plan.id,cycleMonth:month,date:romeDay(),amountCents:10000,competenceMonths:1,
      ...(utility ? {competenceStartMonth:month,competenceEndMonth:month}:{})};
    const initial = await json(plansPath+'/quote?'+new URLSearchParams(payment));
    const total = initial.uncoveredCents-100;
    assert.ok(total>1001);
    const rows = [{month,cents:1001},{month:later,cents:total-1001}];
    const command = {...payment,expectedAvailableCents:initial.availableCents,...(utility ?
      {utilitySavingsCents:100,billBudgetMonths:[month,later],billBudgetAllocations:rows}:
      {recoveryAmountCents:total,recoveryMonths:[month,later],recoveryAllocations:rows})};
    const params = new URLSearchParams({preview:'1'});
    for(const [key,value] of Object.entries(command)) params.set(key,Array.isArray(value)?JSON.stringify(value):String(value));
    const quoted = await json(plansPath+'/quote?'+params);
    assert.deepEqual(quoted.preview.budgetRows,rows);
    assert.equal(quoted.manualAllocationWrites,true);
    const request = {requestId:randomUUID(),expectedRevision:quoted.planRevision,catalogRevision:quoted.catalogRevision,
      command:{...command,type:'pay'}};
    assert.equal((await post(plansPath,request)).paymentId,request.requestId);
    assert.equal((await post(plansPath,request)).paymentId,request.requestId);
  }
  cookie = '';
  assert.equal((await call('/api/v2/finance/budget-corrected?month='+month)).status,401);
});
