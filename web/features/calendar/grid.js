// Index once per render. Calendar markers include skipped events for the
// existing accessible labels, while visible rows follow the agenda filter.
function group(records, dates) {
  const groups = new Map();
  for (const record of records || []) {
    for (const day of dates(record)) {
      if (!day) continue;
      if (!groups.has(day)) groups.set(day, []);
      groups.get(day).push(record);
    }
  }
  return groups;
}

const rank = {hijri:0, ev:1, p:1, task:2};
function items(day, events, personal, tasks, ui) {
  const out = [];
  for (const text of ui.holidays(day) || []) out.push({k:'hijri',text});
  for (const e of events) {
    if (e.occurrence_status === 'skipped') continue;
    out.push({k:'ev', time:e.start_time || '', text:e.title, done:e.occurrence_status==='done'});
  }
  for (const entry of personal) {
    const t = ui.type(entry.type), people = ui.people(entry);
    const text = t.name + (people.length ? ' · ' + people.join(', ') : '');
    out.push({k:'p',time:entry.time || '',text,t});
  }
  for (const task of tasks) out.push({k:'task',text:task.title});
  return out.sort((a,b)=>rank[a.k]-rank[b.k] || (a.time||'99').localeCompare(b.time||'99'));
}

function line(item, ui) {
  const color = item.t ? ui.color(item.t.color) : `var(--c1-${item.k})`;
  const icon = item.t
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ui.icons[item.t.icon] || ui.icons.sparkles}"/></svg>`
    : '';
  const time = item.time ? `<em>${ui.escape(item.time)}</em>` : '';
  return `<span class="c1-it c1-${item.k}${item.done?' done':''}" style="--c:${color}">${icon}${time}<span>${ui.escape(item.text)}</span></span>`;
}

function content(number,kind,list,ui) {
  const types = new Map();
  for (const {t} of list) if (t && !types.has(t.id)) types.set(t.id,t);
  const icons = types.size ? `<span class="c1-pi">${[...types.values()].map(t=>ui.icon(t)).join('')}</span>` : '';
  const shift = kind ? `<span class="c1-shift">${ui.escape(ui.abbr[kind] || '')}</span>` : '';
  return `<span class="c1-head"><span class="c1-n">${number}</span>${shift}${icons}</span>` +
    `<span class="c1-list" aria-hidden="true">${list.map(item=>line(item,ui)).join('')}<span class="c1-more" hidden></span></span>`;
}

export function calendarGrid(life, entries, ui) {
  const [year,month] = life.month.split('-').map(Number);
  const first = new Date(Date.UTC(year,month-1,1));
  const days = new Date(Date.UTC(year,month,0)).getUTCDate();
  const offset = (first.getUTCDay()+6)%7;
  const weeks = Math.ceil((offset+days)/7);
  const shifts = new Map(life.data.shifts.map(s=>[s.day,s.kind]));
  const events = group(life.data.events, e=>[e.day]);
  const personal = group(entries, e=>[e.day]);
  const tasks = group(life.data.tasks, t=>{
    if (t.status==='done') return [];
    return t.due_date===t.scheduled_date ? [t.due_date] : [t.scheduled_date,t.due_date];
  });
  let cells = '';
  for (let i=0;i<weeks*7;i++) {
    const date = new Date(Date.UTC(year,month-1,i-offset+1));
    const day = date.toISOString().slice(0,10);
    const other = date.getUTCMonth()!==month-1;
    const kind = shifts.get(day);
    const meetings = events.get(day) || [], todos = tasks.get(day) || [], privateEvents = other ? [] : personal.get(day)||[];
    const list = other ? [] : items(day,meetings,privateEvents,todos,ui);
    const label = kind ? ' · '+ui.shifts[kind] : '';
    const description = ui.date(day) + label + (meetings.length ? ' · '+meetings.length+(meetings.length===1?' evento':' eventi') : '') + (privateEvents.length ? ' · '+privateEvents.length+(privateEvents.length===1?' evento personale':' eventi personali') : '') + (todos.length ? ' · attività' : '');
    const classes = ['os-day',other && 'other',day===life.data.today && 'today',day===life.selected && 'selected','c1'];
    if (i%7===0) cells+='<div class="os-calendar-week">';
    cells+=`<button class="${classes.filter(Boolean).join(' ')}" data-life-day="${day}" data-kind="${ui.escape(kind||'')}" aria-label="${ui.escape(description)}" title="${ui.escape(day+label)}">` +
      content(date.getUTCDate(),kind,list,ui)+'</button>';
    if (i%7===6) cells+='</div>';
  }
  return {cells, weeks, year, month, shift:shifts.get(life.selected),
    events:events.get(life.selected)||[],tasks:tasks.get(life.selected)||[]};
}
