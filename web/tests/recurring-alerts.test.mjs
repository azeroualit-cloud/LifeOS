import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recurringAlerts} from '../features/finance/recurring-alerts.js';
const config={recurringOn:true,recP:25,recE:15};
const row=(date,amount,type='Spesa',status='Eseguito')=>({date,amount,type,status,category:'Benzina'});
const data=transactions=>({recurring:[{name:'Benzina',estimate:150}],transactions});
const alerts=(rows,today='2026-07-14')=>recurringAlerts(data(rows),config,today,String);
test('expenses use cents, valid date, actual day/status, not incoming money',()=>{
  assert.equal(alerts([row('2026-07-14',-175),row('2026-07-14',-50,'Entrata'),row('2026-07-14',-50,'Spesa','In attesa'),row('2026-07-15',-50),row('2026-07-14',-Infinity)]).length,0);
  assert.equal(alerts([row('2026-07-14',-187.50)]).length,0);
  assert.equal(alerts([row('2026-07-14',-187.51)]).length,1);
});
test('ignore fingerprint stable for same month and threshold, changes for rollover',()=>{
  const [a]=alerts([row('2026-07-14',-200)]);
  const [b]=alerts([row('2026-07-14',-220)]);
  const [c]=alerts([row('2026-08-14',-220)],'2026-08-14');
  assert.equal(a.dismissal,b.dismissal);
  assert.notEqual(a.dismissal,c.dismissal);
  assert.notEqual(a.body,b.body);
});
