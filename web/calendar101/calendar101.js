/* CALENDARIO-101 (7/12, feedback Nas): cella ripensata (numero in cerchio fisso, turno a destra del numero, sfondo del turno,
   eventi come righe colorate: eventi del calendario, eventi personali col colore del loro tipo, attività), agenda alta quanto
   il mese, editor evento come vero popup al centro (prima finiva dentro l'agenda) e aprire un evento non cambia più mese. */
(() => {
  const esc = (s) => osSafe(String(s ?? ""));
  const iconC = etIcon;
  // Il colore del tipo arriva anche come variabile: gli strati neutri sovrascrivono color con !important.
  etIcon = function (t, cls) { return iconC(t, cls).replace('style="color:', `style="--et-c:${etColor(t?.color)};color:`); };

  function items(day) {
    const out = [];
    for (const t of osIslamicEvents(day) || []) out.push({ k: "hijri", text: t });
    for (const e of (life.data?.events || []).filter((x) => x.day === day && x.occurrence_status !== "skipped"))
      out.push({ k: "ev", time: e.start_time || "", text: e.title, done: e.occurrence_status === "done" });
    for (const e of (osPrivate.doc?.entries || []).filter((x) => x.day === day)) {
      const t = etType(e.type), ppl = etPeople(e);
      out.push({ k: "p", time: e.time || "", text: t.name + (ppl.length ? " · " + ppl.join(", ") : ""), t });
    }
    for (const t of (life.data?.tasks || []).filter((x) => x.status !== "done" && (x.scheduled_date === day || x.due_date === day)))
      out.push({ k: "task", text: t.title });
    const rank = { hijri: 0, ev: 1, p: 1, task: 2 };
    return out.sort((a, b) => rank[a.k] - rank[b.k] || (a.time || "99").localeCompare(b.time || "99"));
  }
  function line(it) {
    const c = it.k === "p" ? etColor(it.t.color) : `var(--c1-${it.k})`;
    const ic = it.k === "p" ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ET_ICONS[it.t.icon] || ET_ICONS.sparkles}"/></svg>` : "";
    return `<span class="c1-it c1-${it.k}${it.done ? " done" : ""}" style="--c:${c}">${ic}${it.time ? `<em>${esc(it.time)}</em>` : ""}<span>${esc(it.text)}</span></span>`;
  }
  // Eventi personali nella cella: solo l'icona del tipo, col suo colore (una per tipo).
  function pi(list) {
    const seen = new Map();
    for (const it of list) if (it.k === "p" && !seen.has(it.t.id)) seen.set(it.t.id, it.t);
    return seen.size ? `<span class="c1-pi">${[...seen.values()].map((t) => etIcon(t)).join("")}</span>` : "";
  }
  const base = osCalendar;
  osCalendar = function () {
    const html = base.apply(this, arguments);
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    for (const b of tpl.content.querySelectorAll(".os-day[data-life-day]")) {
      const day = b.dataset.lifeDay, kind = b.dataset.kind, list = b.classList.contains("other") ? [] : items(day);
      b.innerHTML = `<span class="c1-head"><span class="c1-n">${Number(day.slice(8))}</span>${kind ? `<span class="c1-shift">${esc(osShiftAbbr[kind] || "")}</span>` : ""}${pi(list)}</span>`
        + `<span class="c1-list" aria-hidden="true">${list.map(line).join("")}<span class="c1-more" hidden></span></span>`;
      b.classList.add("c1");
    }
    return tpl.innerHTML;
  };

  // Aprire un evento dal calendario: resta nel mese e nel giorno scelti, apre il popup al centro.
  const openBase = osOpenEvent;
  osOpenEvent = function (id, splitFrom = null) {
    if (typeof state === "undefined" || state.view !== "calendar" || splitFrom || id === "new") return openBase(id, splitFrom);
    const n = Number(id), inData = [life.data.events, life.data.upcomingEvents, life.data.activityEvents].some((l) => (l || []).some((e) => e.id === n));
    if (!inData) {
      const ahead = (life.ahead?.events || []).find((e) => e.id === n);
      if (!ahead) return openBase(id, splitFrom);
      life.data.upcomingEvents = [...(life.data.upcomingEvents || []), ahead];
    }
    life.editingSplitFrom = null; life.editingEvent = n; life.creatingEvent = false; life.tool = "event";
    renderLifeOS();
    setTimeout(() => document.querySelector("#os-event-editor [name=title]")?.focus({ preventScroll: true }), 30);
  };

  // Dopo ogni disegno: editor portato fuori dalla pagina (un antenato con transform lo spostava) e agenda alta quanto il mese.
  function after() {
    document.querySelectorAll(".c1-host").forEach((h) => h.remove());
    const ed = document.querySelector("#calendar #os-event-editor");
    if (ed) {
      const host = document.createElement("div");
      host.className = "c1-host";
      host.addEventListener("mousedown", (e) => { if (e.target === host) host.dataset.down = "1"; });
      host.addEventListener("click", (e) => { if (e.target === host && host.dataset.down) osClose(); host.dataset.down = ""; });
      host.appendChild(ed);
      document.body.appendChild(host);
    }
    fit();
  }
  // Righe che entrano nella cella; le altre diventano «+N altri».
  function lines() {
    for (const list of document.querySelectorAll("#calendar .os-day.c1 .c1-list")) {
      const its = [...list.querySelectorAll(".c1-it:not(.c1-p)")], more = list.querySelector(".c1-more");
      its.forEach((x) => (x.hidden = false)); more.hidden = true;
      if (!its.length || innerWidth <= 760) continue;
      const cell = list.parentElement, room = cell.clientHeight - 12 - (cell.querySelector(".c1-head")?.offsetHeight || 24) - 6, row = 19;
      let fitN = Math.max(1, Math.floor((room + 2) / row));
      if (its.length > fitN) { fitN = Math.max(1, Math.floor((room - 14 + 2) / row)); its.slice(fitN).forEach((x) => (x.hidden = true)); more.hidden = false; more.textContent = `+${its.length - fitN} altri`; }
    }
  }
  function fit() {
    lines();
    const cal = document.querySelector("#calendar.active"), det = cal?.querySelector(".os-calendar-details");
    if (!det) return;
    if (innerWidth < 1100) { det.style.maxHeight = ""; return; }
    const top = cal.querySelector(".os-month-header")?.getBoundingClientRect().top, bottom = cal.querySelector(".os-days")?.getBoundingClientRect().bottom;
    if (top != null && bottom != null) det.style.maxHeight = Math.round(bottom - top) + "px";
  }
  const renderBase = renderLifeOS;
  renderLifeOS = function () { const r = renderBase.apply(this, arguments); if (typeof state !== "undefined" && state.view === "calendar") after(); else document.querySelectorAll(".c1-host").forEach((h) => h.remove()); return r; };
  addEventListener("resize", fit);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.querySelector(".c1-host #os-event-editor")) osClose(); });
})();
