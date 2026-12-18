import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const clock = readFileSync(new URL("../habit-day.js",import.meta.url),"utf8").replaceAll("\r\n","\n").trim();
const sec = iso => Date.parse(iso)/1000;
const cases = [
  ["2027-01-01T04:59:00+01:00",false,"2026-12-31"],
  ["2027-01-01T05:00:00+01:00",false,"2027-01-01"],
  ["2027-01-01T06:59:00+01:00",true,"2026-12-31"],
  ["2027-01-01T07:00:00+01:00",true,"2027-01-01"],
  ["2027-03-28T05:00:00+02:00",false,"2027-03-28"],
  ["2027-10-31T02:30:00+02:00",true,"2027-10-30"],
  ["2027-10-31T02:30:00+01:00",true,"2027-10-30"]
];

for (const path of process.argv.slice(2).length ? process.argv.slice(2) : [new URL("../worker.mjs",import.meta.url)]) {
  const src = readFileSync(path,"utf8").replaceAll("\r\n","\n");
  const tail = src.slice(src.lastIndexOf("function habitClock111("));
  assert.ok(tail.startsWith(clock));
  const validate = vm.runInNewContext(tail + "\nvalidateHabitDay111", {nowDay:()=>"2027-01-01"});
  const handler = src.slice(src.indexOf('if (method === "setRoutineCheck")')).split('return true;')[0];
  assert.equal(handler.match(/\.bind\(id, x.day\)/g)?.length,2);
  assert.ok(handler.includes("await validateHabitDay111"));
  assert.ok(src.includes("prev.day=date(?1,'-1 day')"));
  const app = src.split("\n").find(l=>l.startsWith("var APP_HTML = "));
  const html = app?.includes("function habitView111") ? JSON.parse(app.slice(15,-1)) : readFileSync(new URL("../app.html",import.meta.url),"utf8");
  const view=vm.runInNewContext(html.slice(html.indexOf("function habitClock111("),html.indexOf("      function osToday() {"))+"\nhabitView111");
  for (const [time,night,day] of cases) {
    const today=time.slice(0,10),yesterday=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
    const db={prepare:sql=>{assert.match(sql,/os_shifts/);return {bind:key=>{assert.equal(key,yesterday);return {first:()=>night?{kind:"night"}:null}}}}};
    const habitAt=sec(time);
    const later=(habitAt+86400)*1000;
    await validate(db,{day,habitAt},later);
    await assert.rejects(validate(db,{day:day===today?yesterday:today,habitAt},later));
    const data={today,shifts:night?[{day:yesterday,kind:"night"}]:[],routines:[{checked:0,previousChecked:1}]};
    const result=view(data,habitAt*1000);
    assert.equal(result.day,day);
    assert.equal(result.rows[0].checked,day===today?0:1);
    assert.equal(data.routines[0].checked,0);
  }
  await assert.rejects(validate({}, {day:"2026-12-31"}));
  await validate({}, {day:"2027-01-01"});
  await assert.rejects(validate({}, {day:"2027-01-01",habitAt:Infinity}));
  console.log("Habit clock, both check dates, offline replay, DST, legacy and invalid writes OK");
}
