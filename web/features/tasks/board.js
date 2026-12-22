const romeDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Rome'});

// An event can arrive from three feeds. Occurrences on different days are distinct.
function openEvents(data, today) {
  const tomorrow = new Date(Date.parse(today + 'T12:00:00Z') + 86400000).toISOString().slice(0,10);
  const seen = new Set();
  const events = [];
  for (const feed of [data.activityEvents, data.events, data.upcomingEvents]) {
    for (const event of feed || []) {
      if (event.day < today || event.day > tomorrow) continue;
      if (event.occurrence_status && event.occurrence_status !== 'open') continue;
      const key = event.id + ':' + event.day;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push(event);
    }
  }
  return events.sort((a,b) => a.day.localeCompare(b.day) ||
    (a.start_time || '').localeCompare(b.start_time || '') || a.id - b.id);
}

export function taskBoard(data, now = new Date()) {
  const today = romeDay.format(now);
  const events = openEvents(data, today);
  const later = [];
  const lists = new Map(data.categories.map(category => [category.key, {
    category, todo: [], waiting: [], done: [], evs: category.key === 'action' ? events : []
  }]));
  // Preserve manual ordering and include scheduled tasks even from retired lists.
  for (const task of data.tasks) {
    const list = lists.get(task.list_kind);
    if (task.status === 'done') list?.done.push(task);
    else if (task.scheduled_date > today) later.push(task);
    else if (task.status === 'todo') list?.todo.push(task);
    else if (task.status === 'waiting') list?.waiting.push(task);
  }
  later.sort((a,b) => a.scheduled_date.localeCompare(b.scheduled_date));
  return {columns: [...lists.values()], later};
}

export function renderTaskBoard(data, reorder, {osSafe, osDate, osTaskRow}) {
  const {columns, later} = taskBoard(data);
  const eventRow = (e) => `<div class="os-task os-task-event"><span aria-hidden="true"></span><button class="os-check" data-life-occurrence="${e.id}:${e.day}:done" aria-label="Completa ${osSafe(e.title)}"></button><button class="os-task-title" data-life-event="${e.id}">${osSafe(e.title)}<small>${osDate(e.day)}${e.start_time ? " · " + osSafe(e.start_time) : ""}</small></button></div>`;
  const column = ({category: c, todo, waiting, done, evs}) => {
    return `<section class="card t99-col" data-t99-col="${osSafe(c.key)}"><div class="t99-head"><h2>${osSafe(c.label)}</h2><small>${todo.length + evs.length ? todo.length + evs.length + " aperte" : "niente da fare"}</small></div>
      <form class="t99-add" data-t99-add="${osSafe(c.key)}" autocomplete="off"><input name="title" maxlength="160" placeholder="+ Aggiungi a ${osSafe(c.label)}…" aria-label="Nuova voce in ${osSafe(c.label)}"></form>
      <div class="t99-list os-category-page ${reorder ? "is-reordering" : ""}">${evs.map(eventRow).join("")}${todo.map(osTaskRow).join("")}${!todo.length && !evs.length ? '<p class="os-task-empty">Nessuna attività aperta</p>' : ""}
      ${waiting.length ? `<details class="t99-fold"><summary>In attesa · ${waiting.length}</summary>${waiting.map(osTaskRow).join("")}</details>` : ""}
      ${done.length ? `<details class="os-completed t99-fold"><summary>Completate · ${done.length}</summary>${done.map(osTaskRow).join("")}</details>` : ""}</div></section>`;
  };
  return `<div class="t99"><div class="t99-top"><div class="a100-help"><button type="button" class="fb-info a100-i" data-a100-info title="Come funziona" aria-label="Come funziona" aria-expanded="false">i</button><p hidden>Tutte le liste affiancate: scrivi e premi Invio per aggiungere, spunta per completare.</p></div><div class="actions"><button data-life-reorder aria-pressed="${reorder}">${reorder ? "Fine" : "Riordina"}</button><button data-life-category aria-label="Gestisci categorie" title="Gestisci categorie">Liste</button></div></div>
    <div class="t99-board">${columns.map(column).join("")}</div>
    ${later.length ? `<section class="card t99-later"><h2>Con una data</h2><div>${later.slice(0, 8).map((t) => `<button class="t99-dated" data-life-task="${t.id}">${osSafe(t.title)}<small>${osDate(t.scheduled_date)}</small></button>`).join("")}</div></section>` : ""}</div>`;
}
