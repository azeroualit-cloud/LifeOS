import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
import assert from 'node:assert/strict';
import {taskBoard} from '../features/tasks/board.js';

const [original, candidate] = process.argv.slice(2).map(file=>readFileSync(file,'utf8'));
const now = new Date('2026-03-29T22:15:00Z');
const day = '2026-03-30';
const event = {id: 4, title:'Cena <&>', day};
const data = {
  categories:['action','shopping','empty'].map(key=>({key,label:key})),
  activityEvents:[event],
  events:[event,{...event,day:'2026-03-31'},{...event,id:5,occurrence_status:'done'}],
  upcomingEvents:[{...event,day:'2026-04-01'}],
  tasks:Array.from({length:80}, (_,id)=>({
    id, title:'<Test> '+id,
    status:['todo','done','waiting'][id%3],
    scheduled_date:['',day,'2026-04-02','2026-04-01','2026-03-29'][id%5],
    list_kind:['action','shopping','archived'][id%3===0 ? id%5%3 : id%2]
  }))
};
const result = taskBoard(data,now);
assert.deepEqual(result.columns[0].evs.map(e=>e.day),[day,'2026-03-31']);
assert.equal(result.columns[2].todo.length,0);
assert.ok(result.later.every(t=>t.status!=='done' && t.scheduled_date>day));

function render(html, migrated) {
  const life = {data,reorder:false};
  const ctx = createContext({
    life, document:{addEventListener(){}},
    Date:class extends Date { constructor(...args){ super(...(args.length ? args : [now])); } },
    osSafe:value=>value.replaceAll('<','&lt;'), osDate:day=>day, osTaskRow:t=>'#'+t.id+'|'
  });
  const script = id=>html.split('<script id="'+id+'">')[1].split('</script>')[0];
  if (migrated) runInContext(script('life-core'),ctx);
  runInContext(script('lifeos-tasks99'),ctx);
  runInContext(script('lifeos-attivita100'),ctx);
  if (migrated) assert.match(ctx.osTasks.toString(),/LifeCore.renderTaskBoard/);
  const normal = ctx.osTasks();
  life.reorder=true;
  return [normal,ctx.osTasks()];
}
assert.deepEqual(render(candidate,true),render(original,false));
console.log('Task board matches source in normal and reorder modes across Rome DST, scheduled tasks and event feeds.');
