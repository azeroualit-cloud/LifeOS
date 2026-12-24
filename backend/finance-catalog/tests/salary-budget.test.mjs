import {test} from 'node:test';
import assert from 'node:assert/strict';
import {salaryByReceipt} from '../../finance-budget/domain/salary.mjs';
const money=(date,cents,row,categoryId='salary')=>({row,date,amountCents:cents,account:'Trade Republic',type:'Entrata',status:'Eseguito',categoryId});
const base=money('2029-12-10',120000,1),bonus=money('2029-12-12',70000,2),part={month:'2029-12',competence:'dic 29',amountCents:70000,status:'Ricostruito',source:'Cedolino aggiuntivo'},verified={month:'2029-12',competence:'nov 29',amountCents:120000,status:'Verificato'},slip={competence:'dic 29',additionalCents:70000};
const calculate=(movements,receipts=[],slips=[],month='2030-01')=>salaryByReceipt({movements,receipts,slips,month,todayDay:'2030-01-20',salaryIds:new Set(['salary'])});
test('salary receipts: actual transfers plus explicit missing payslip components, no duplicate; stable category ID',()=>{
 assert.equal(calculate([base],[],[slip]).averageCents,120000);
 assert.equal(calculate([base],[part]).averageCents,120000);
 assert.equal(calculate([base],[part,part],[slip]).averageCents,190000);
 assert.equal(calculate([base,bonus,{...bonus}],[verified,part],[slip]).averageCents,190000);
 assert.equal(calculate([money('2029-12-10',190000,4)],[verified,part],[slip]).averageCents,190000);
 assert.equal(calculate([],[verified]).known,false);
 assert.equal(calculate([money('2029-12-10',30000,3),money('2029-12-15',40000,4)],[part],[slip]).averageCents,70000);
 assert.equal(calculate([base],[{...part,status:'Previsto'}],[slip]).averageCents,120000);
 assert.equal(calculate([base],[{...part,amountCents:70100}],[slip]).averageCents,120000);
 assert.equal(calculate([money('2029-12-10',120000,4,'not-salary')]).known,false);
});
test('uses 12-month window, excludes future/unobserved and independently rounds cents',()=>{const year=Array.from({length:12},(_,i)=>money('2029-'+String(i+1).padStart(2,'0')+'-01',100000,i+10));const rows=[...year,bonus,money('2030-01-01',160000,25),money('2030-01-21',300000,26)];const avg=calculate(rows);assert.equal(avg.averageCents,110833);assert.equal(avg.from,'2029-02');assert.equal(avg.to,'2030-01');assert.equal(calculate(year).months,11);assert.deepEqual(calculate(year).missing,['2030-01']);assert.equal(calculate([money('2029-12-01',5001,10),money('2030-01-02',5002,11)]).averageCents,5002);});
