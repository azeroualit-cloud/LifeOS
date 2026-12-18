"""Patch only the habit read, write and browser presentation paths."""
import json
import re
from pathlib import Path

CLOCK = (Path(__file__).resolve().parents[1] / "web/habit-day.js").read_text(encoding="utf8")


def once(src, before, after):
    if src.count(before) != 1:
        raise ValueError(before[:100])
    return src.replace(before, after)


def service(src):
    # ?1 reuses the already bound civil date. The existing PK covers both joins.
    src = once(src, "OR day=? OR day=? ORDER BY day", "OR day=? OR day=? OR day=date(?3,'-1 day') ORDER BY day")
    src = once(src, "AS checked FROM os_routines r LEFT JOIN os_routine_checks c ON c.routine_id=r.id AND c.day=?",
               "AS checked, CASE WHEN prev.routine_id IS NULL THEN 0 ELSE 1 END AS previousChecked FROM os_routines r LEFT JOIN os_routine_checks c ON c.routine_id=r.id AND c.day=? LEFT JOIN os_routine_checks prev ON prev.routine_id=r.id AND prev.day=date(?1,'-1 day')")
    i = src.index('if (method === "setRoutineCheck")')
    j = src.index('return true;', i)
    part = src[i:j]
    a = part.index('if (x.day !== nowDay())')
    b = part.index(');', a) + 2
    part = part[:a] + 'await validateHabitDay111(env.DB, x);' + part[b:].replace('nowDay()', 'x.day')
    src = src[:i] + part + src[j:]
    return src + '\n' + CLOCK + '''
async function validateHabitDay111(db, x, now = Date.now()) {
  // Existing clients present the civil date and its own checked flag.
  if (x.habitAt === undefined) {
    if (x.day !== nowDay()) throw Error("Aggiorna le abitudini e riprova.");
    return;
  }
  const at = x.habitAt * 1000;
  if (!Number.isFinite(x.habitAt) || at <= 0 || at > now + 120000) throw Error("Orario non valido.");
  const clock = habitClock111(at);
  const night = clock.hour >= 5 && clock.hour < 7 &&
    (await db.prepare("SELECT kind FROM os_shifts WHERE day=?").bind(clock.yesterday).first())?.kind === "night";
  if (x.day !== habitDate111(clock, night)) throw Error("Giornata cambiata. Aggiorna le abitudini e riprova.");
}
'''


def page(html):
    marker = "      function osToday() {"
    html = once(html, marker, CLOCK + '''
      let renderedHabitDay111;
      function habitView111(data, at = Date.now()) {
        const clock = habitClock111(at);
        const night = (data.shifts || []).some(s => s.day === clock.yesterday && s.kind === "night");
        const day = habitDate111(clock, night);
        const field = day === data.today ? "checked" : "previousChecked";
        return {day, field, rows: (data.routines || []).map(h => ({...h, checked:h[field]}))};
      }
      function displayHabits111(data) {
        const view = habitView111(data);
        renderedHabitDay111 = view.day;
        return view;
      }
''' + marker)
    if 'case "setRoutineCheck":' in html:
        html = once(html, 'for (const r of this.archive.life.routines || []) r.checked = 0;',
                    """for (const r of this.archive.life.routines || []) {
          r.previousChecked = this.archive.routineDay === addDay(this.today, -1) ? r.checked : 0;
          r.checked = 0;
        }""")
        html = once(html, 'if (p.day !== this.today) throw Error(',
                    'if (p.day !== habitView111({...life2, today:this.today}, p.habitAt ? p.habitAt * 1000 : Date.now()).day) throw Error(')
        html = once(html, 'habitDue(life2.routines.find((r) => r.id === id), this.today)',
                    'habitDue(life2.routines.find((r) => r.id === id), p.day)')
        html = once(html, 'id, checked: p.checked ? 1 : 0', 'id, [p.day === this.today ? "checked" : "previousChecked"]: p.checked ? 1 : 0')
    if 'const habits = d.routines || [],' in html:
        html = once(html, 'const habits = d.routines || [],', 'const habits = displayHabits111(d).rows,')
        html = once(html, 'const habits=(d.routines||[]).filter(h=>lifeOSHabits.due(h,today)),',
                    'const view111=displayHabits111(d), habits=view111.rows.filter(h=>lifeOSHabits.due(h,view111.day)),')
    else:
        html = once(html, 'const habits = (d.routines || []).filter(h => !h.schedule || osRoutineDue(h.schedule, d.today)),',
                    'const view111 = displayHabits111(d), habits = view111.rows.filter(h => !h.schedule || osRoutineDue(h.schedule, view111.day)),')
    html = once(html, '''const checked = !habit.checked,
            day = life.data.today;
          habit.checked = checked ? 1 : 0;''', '''const at = Date.now(), {day, field} = habitView111(life.data, at);
          if (day !== renderedHabitDay111) {
            document.getElementById("today").innerHTML = osToday();
            return;
          }
          const checked = !habit[field];
          habit[field] = checked ? 1 : 0;''')
    html = once(html, 'osRequest("setRoutineCheck", { id, checked, day })',
                'osRequest("setRoutineCheck", { id, checked, day, habitAt: at / 1000 })')
    marker = '        const box = document.querySelector(".os-solar-inline");'
    return once(html, marker, '''        if (renderedHabitDay111 && renderedHabitDay111 !== habitView111(life.data).day) {
          document.getElementById("today").innerHTML = osToday();
        }
''' + marker)


def patch(src, website):
    if website:
        line = next(l for l in src.splitlines() if l.startswith("var APP_HTML = "))
        html = json.loads(line[15:-1])
        src = once(src, line, "var APP_HTML = " + json.dumps(page(html), ensure_ascii=False) + ";")
    return service(src)
