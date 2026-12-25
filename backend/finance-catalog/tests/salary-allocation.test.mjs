import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBudget } from '../../finance-budget/application/get-budget.mjs';
import { projectSalaryAllocation } from '../../finance-budget/application/salary-allocation.mjs';

const month = '2026-10', today = '2026-10-25';
const movement = (row, categoryId, amountCents, type = 'Spesa', treatment = 'ordinary', date = '2026-10-10', account = 'Trade Republic') =>
	({ row, categoryId, amountCents, type, account, date, status: 'Eseguito', policy: { treatment, recovery: [] } });
const salaryRows = [movement(90, 'salary', 160000, 'Entrata', 'ordinary', '2026-09-10'), movement(91, 'salary', 200000, 'Entrata')];
const roles = { salary: new Set(['salary']), utility: new Set(['water']), savings: new Set(['saving']), fuel: new Set(), refund: new Set(['refund']) };
const catalog = {
	groups: [{id:'home',name:'Casa',archived:false},{id:'daily',name:'Cibo',archived:false},{id:'income',name:'Entrate',archived:false},{id:'save',name:'Obiettivi',archived:false}],
	categories: [
		{id:'groceries',name:'Spesa',groupId:'daily',kind:'expense',archived:false},
		{id:'rent',name:'Affitto',groupId:'home',kind:'expense',archived:false},
		{id:'water',name:'Acqua',groupId:'home',kind:'expense',archived:false},
		{id:'saving',name:'Risparmio',groupId:'save',kind:'expense',archived:false},
		{id:'salary',name:'Stipendio',groupId:'income',kind:'income',archived:false},
		{id:'refund',name:'Rimborso',groupId:'income',kind:'income',archived:false},
	],
};
const data = (options = {}) => ({
	revision: 7, profileRevision: 3, sourceComplete: true, roles, catalog, aliases: [], receipts: [], slips: [], rawMovements: [],
	fixed: [], movements: salaryRows, allocations: [], links: [], planState: {plans:{},payments:{},expenseRoutingCommands:{}}, ...options,
});
const run = options => calculateBudget(data(options), month, today);
const amounts = rows => rows.map(({kind,categoryId,groupId,cents}) => ({kind,categoryId,groupId,cents}));
function reconciled(budget) {
	const dto = budget.salaryAllocation;
	assert.equal(dto.version, 1);
	assert.equal(dto.month, month);
	assert.equal(dto.asOfDay, today);
	assert.equal(dto.revision, budget.revision);
	assert.equal(dto.profileRevision, budget.profileRevision);
	assert.equal(dto.complete, budget.complete);
	for (const key of ['salaryCents','committedCents','spentCents','remainingCents','unknownCount','unknownCents']) assert.equal(dto[key], budget[key]);
	assert.deepEqual(dto.coverage, budget.coverage);
	assert.equal(dto.spending.reduce((sum,r)=>sum+r.cents,0), budget.spentCents);
	assert.equal(dto.commitments.reduce((sum,r)=>sum+r.cents,0), budget.committedCents);
	if (budget.complete) assert.equal(dto.salaryCents-dto.committedCents-dto.spentCents,dto.remainingCents);
	return dto;
}

test('ordinary salary distribution excludes internal transfer, investment and future movement without rescaling cents', () => {
	const b=run({movements:[...salaryRows,movement(1,'groceries',-10000),movement(2,'transfer',-90000,'Trasferimento'),movement(3,'transfer',90000,'Trasferimento','ordinary','2026-10-10','Revolut'),movement(4,'invest',-3501,'Investimento'),movement(5,'groceries',-9999,'Spesa','ordinary','2026-10-30')]});
	assert.equal(b.salaryCents,180000); assert.equal(b.spentCents,10000); assert.equal(b.remainingCents,170000);
	assert.deepEqual(amounts(reconciled(b).spending),[{kind:'ordinary',categoryId:'groceries',groupId:'daily',cents:10000}]);
});

test('canonical utility commitment excludes its separate cost fund; exact commitments remain unchanged', () => {
	const water={id:'water-plan',name:'Fondo acqua',categoryId:'water',kind:'estimated',status:'active',startMonth:month,amountCents:5000};
	const b=run({fixed:[{categoryId:'rent',estimateCents:50000},{categoryId:'water',estimateCents:5000}],movements:[...salaryRows,movement(1,'groceries',-10000)],planState:{plans:{water},payments:{}}});
	assert.equal(b.committedCents,55000); assert.equal(b.spentCents,10000); assert.equal(b.remainingCents,115000);
	const dto=reconciled(b);
	assert.deepEqual(amounts(dto.commitments.filter(r=>r.cents!==0)),[{kind:'fixed',categoryId:'rent',groupId:'home',cents:50000},{kind:'fixed',categoryId:'water',groupId:'home',cents:5000}]);
	assert.equal(b.planView.plans[0].utilityCostFund,true); assert.equal(b.planView.plans[0].contributionCents,5000);
	assert.ok(dto.commitments.every(r=>r.planId!=='water-plan'));
});

test('qualifying refund keeps its own negative signed identity; unknown salary remains null', () => {
	const rows=[movement(1,'groceries',-10000),movement(2,'refund',20000,'Entrata')];
	let b=run({movements:[...salaryRows,...rows]}); assert.equal(b.spentCents,-10000); assert.equal(b.remainingCents,190000);
	assert.deepEqual(amounts(reconciled(b).spending),[{kind:'ordinary',categoryId:'groceries',groupId:'daily',cents:10000},{kind:'refund',categoryId:'refund',groupId:'income',cents:-20000}]);
	b=run({movements:[rows[0]]}); assert.equal(b.salaryCents,null); assert.equal(b.remainingCents,null);
	const unknown=reconciled(b); assert.equal(unknown.salaryCents,null); assert.equal(unknown.remainingCents,null); assert.equal(unknown.complete,false);
});

test('same name plan and expense coexist; linked amount and unknown/explicit-unallocated rows preserve exact cents and group identity', () => {
	const fund={id:'fund-id',name:'Spesa',categoryId:'saving',kind:'fund',status:'active',startMonth:month,amountCents:3001};
	const options={movements:[...salaryRows,movement(1,'groceries',-12345),movement(2,null,-101),movement(3,null,-999,'Spesa','auto')],
		links:[{movement_source_row:1,attributed_cents:2345,role:'payment'}],planState:{plans:{fund},payments:{}}};
	const b=run(options); assert.equal(b.committedCents,3001);assert.equal(b.spentCents,10101);assert.equal(b.unknownCents,999);assert.equal(b.unknownCount,1);assert.equal(b.remainingCents,null);
	let dto=reconciled(b); assert.equal(dto.complete,false);
	assert.deepEqual(amounts(dto.spending),[{kind:'ordinary',categoryId:'groceries',groupId:'daily',cents:10000},{kind:'ordinary',categoryId:null,groupId:null,cents:101}]);
	assert.equal(dto.spending[0].categoryName,'Spesa'); assert.equal(dto.spending[1].categoryName,null); assert.equal(dto.spending[1].groupName,null);
	assert.equal(dto.commitments.find(r=>r.planId===fund.id).name,'Spesa'); assert.equal(dto.commitments.find(r=>r.planId===fund.id).planKind,'fund');
	const renamed=structuredClone(catalog);renamed.groups.find(g=>g.id==='daily').name='Mobilità & altro';
	const after=run({...options,catalog:renamed,revision:8}); dto=reconciled(after);assert.equal(dto.spending[0].groupId,'daily');assert.equal(dto.spending[0].groupName,'Mobilità & altro');assert.equal(dto.spending[0].cents,10000);
});

test('signed advance reversal stays negative and ungrouped; final profile coverage cannot fabricate a partition', () => {
	const advance={id:'advance-id',name:'Anticipo',kind:'advance',status:'active',startMonth:'2026-09',endMonth:'2026-10',beneficiaryMonth:month,amountCents:12345};
	const b=run({planState:{plans:{advance},payments:{}},sourceComplete:false});assert.equal(b.committedCents,-12345);assert.equal(b.remainingCents,null);
	const dto=reconciled(b);assert.equal(dto.complete,false);assert.equal(dto.coverage.profileVerified,false);
	const row=dto.commitments.find(r=>r.planId==='advance-id');assert.equal(row.cents,-12345);assert.equal(row.categoryId,null);assert.equal(row.groupId,null);assert.equal(row.planKind,'advance');
});


test('projection mismatch is unavailable rather than a guessed allocation', () => {
	const b=run({movements:[...salaryRows,movement(1,'groceries',-10000)]});
	const rows=[{kind:'ordinary',categoryId:'groceries',cents:10000}];
	assert.ok(projectSalaryAllocation(b,rows,today));
	assert.equal(projectSalaryAllocation(b,[{...rows[0],cents:9999}],today),null);
	assert.equal(projectSalaryAllocation({...b,committedCents:1},rows,today),null);
	assert.equal(projectSalaryAllocation({...b,remainingCents:b.remainingCents+1},rows,today),null);
	assert.equal(projectSalaryAllocation({...b,complete:false},rows,today),null);
});
