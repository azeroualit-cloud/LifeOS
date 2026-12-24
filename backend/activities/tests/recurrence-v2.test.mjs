import {test} from 'node:test';
import assert from 'node:assert/strict';
import {expandEvents,monthBounds} from '../domain/recurrence.mjs';

test('end-of-month monthly recurrence retains original day, leap year clamps, and cutoff is inclusive',()=>{
 const monthly={id:1,day:'2024-01-31',frequency:'monthly',until_day:'2024-04-30'};
 assert.deepEqual(expandEvents([monthly],'2024-01-01','2024-06-01').map(e=>e.day),['2024-01-31','2024-02-29','2024-03-31','2024-04-30']);
 const yearly={id:2,day:'2024-02-29',frequency:'yearly'};
 assert.deepEqual(expandEvents([yearly],'2025-01-01','2029-01-01').map(e=>e.day),['2025-02-28','2026-02-28','2027-02-28','2028-02-29']);
});
test('weekly recurrence uses civil date over Rome DST, stable source ID, and half-open range',()=>{
 const e={id:7,day:'2026-03-22',frequency:'weekly',start_time:'02:30'};
 const rows=expandEvents([e],'2026-03-29','2026-04-13');assert.deepEqual(rows.map(x=>[x.day,x.start_time,x.id,x.series_day]),[['2026-03-29','02:30',7,'2026-03-22'],['2026-04-05','02:30',7,'2026-03-22'],['2026-04-12','02:30',7,'2026-03-22']]);
 assert.deepEqual(monthBounds('2026-12'),{low:'2026-12-01',high:'2027-01-01'});assert.throws(()=>monthBounds('2026-13'));
});
