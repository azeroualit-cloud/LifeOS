/* ALERTS-UNIFIED-2026-12-14 (Nas: «tutti gli avvisi devono essere modificabili sia dal sito sia dall'app e gestisco io il resto»).
   Avvisi = una sola lista di regole (documento «alerts» v2): niente blocco fisso Finanza, preghiere come regola, popup Nuovo/Modifica
   con anteprima, riepilogo della settimana come finestra (lunedì, prima apertura; la grafica è window.loWeekly del thread Wrapped),
   stato del sistema dal Cron con un solo riquadro quando qualcosa non va. Strato in fondo alla pagina: sostituisce renderAlerts. */
(() => {
  if (typeof hub === "undefined" || typeof renderAlerts !== "function") return;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PRAYERS = [["fajr", "Fajr"], ["sunrise", "Shuruq"], ["dhuhr", "Dhuhr"], ["asr", "Asr"], ["maghrib", "Maghrib"], ["isha", "Isha"]];
  const FIN = { rhythmOn: true, rhythmThreshold: 10, recurringOn: true, recurringPercent: 25, recurringEuro: 15, weeklyOn: true, frequency: 1 };
  const FREQ = [["0", "1 a settimana in tutto"], ["1", "1 al mese per voce"], ["2", "1 al mese in tutto"]];
  const DAYS = [[1, "L"], [2, "M"], [3, "M"], [4, "G"], [5, "V"], [6, "S"], [7, "D"]];
  const DELIVERY = [["sound", "Con suono"], ["silent", "Senza suono"], ["quiet", "Discreta"]];
  const AREAS = [["fin", "Finanza"], ["nut", "Nutrizione"], ["cal", "Calendario"], ["other", "Altro"]];
  const COLOR = { fin: "#a8c7ff", nut: "#4cd27a", cal: "#f2ba87", pray: "#b9a7ff", act: "#f3c84b", sys: "#e0a03a" };
  const P = (d) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    wallet: P('<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M16 12.5h2M6 6l9-3 1 3"/>'), tag: P('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>'),
    euro: P('<path d="M17 6.5A7 7 0 1 0 17 17.5M4.5 10.5h9M4.5 13.5h9"/>'), trend: P('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'),
    repeat: P('<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>'),
    leaf: P('<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7"/>'), pill: P('<rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-40 12 12)"/>'),
    clock: P('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'), cal: P('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    moon: P('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'), bell: P('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>'),
    pulse: P('<path d="M3 12h4l2-5 4 10 2-5h6"/>'), plus: P('<path d="M12 5v14M5 12h14"/>'), x: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  };
  const ht = (k, i) => (typeof HUB_TYPES !== "undefined" && HUB_TYPES[k] && HUB_TYPES[k].params[i]) || null;
  /* Tipi: area, icona, colore, campi (formato HUB_TYPES: [chiave, etichetta, tipo, valore di partenza]), timed = ha ora e giorni. */
  const TYPES = {
    budgetBelow: { label: "Budget sotto una soglia", area: "fin", icon: "wallet", timed: true, params: [["amount", "Soglia", "number", 50, "€"]], sample: (p) => `Ti restano ${Math.max(0, Number(p.amount) - 12)} € per 9 giorni.` },
    categoryOver: { label: "Categoria oltre una cifra", area: "fin", icon: "tag", timed: true, params: [["category", "Categoria", "text", "Benzina"], ["amount", "Oltre", "number", 150, "€ nel mese"]], sample: (p) => `${p.category || "Categoria"}: ${Number(p.amount) + 13} € questo mese, oltre ${p.amount} €.` },
    dailyBudget: { label: "Quanto spendere oggi", area: "fin", icon: "euro", timed: true, params: [], sample: () => "Oggi puoi spendere 38 €." },
    paceAbove: { label: "Ritmo sopra la norma", area: "fin", icon: "trend", params: [["percent", "Oltre la norma di", "number", 10, "%"], ["frequency", "Al massimo", "select:" + FREQ.map(([v, l]) => v + "=" + l).join(","), "1"]], sample: (p) => `Negli ultimi 3 mesi stai spendendo il ${Number(p.percent) + 2}% sopra la tua norma.` },
    recurringOver: { label: "Spese ricorrenti fuori norma", area: "fin", icon: "repeat", params: [["percent", "Oltre la norma di", "number", 25, "%"], ["euro", "E almeno", "number", 15, "€"], ["frequency", "Al massimo", "select:" + FREQ.map(([v, l]) => v + "=" + l).join(","), "1"]], sample: (p) => `Luce: 96 €, il ${Number(p.percent) + 8}% sopra la norma (70 €).` },
    nutritionBelow: { label: "Nutrizione sotto l'obiettivo", area: "nut", icon: "leaf", timed: true, params: [ht("nutritionBelow", 0) || ["nutrient", "Cosa", "select:kcal=Calorie,protein=Proteine,fibre=Fibre", "protein"], ["percent", "Sotto il", "number", 70, "% dell'obiettivo"]], sample: (p) => ({ kcal: "Calorie: 1.240 / 2.400 kcal.", fibre: "Fibre: 12 / 30 g." }[p.nutrient] || "Proteine: 92 / 160 g.") },
    micronutrientBelow: { label: "Micronutrienti bassi", area: "nut", icon: "pill", timed: true, params: [ht("micronutrientBelow", 0) || ["nutrient", "Quale", "select:any=Qualsiasi", "any"], ["percent", "Sotto il", "number", 50, "% del riferimento"], ["days", "Per giorni di fila", "number", 5]], sample: (p) => `Negli ultimi ${p.days || 5} giorni con diario: Vit. D 31%, Potassio 44% del riferimento.` },
    shiftTomorrow: { label: "Turno di domani", area: "cal", icon: "clock", timed: true, params: [], sample: () => "Domani: Mattina." },
    eventTomorrow: { label: "Impegni di domani", area: "cal", icon: "cal", timed: true, params: [], sample: () => "Domani: Dentista, Cena con Luca." },
    prayerTimes: { label: "Orari della preghiera", area: "other", color: "pray", icon: "moon", params: [], sample: (p) => `Maghrib tra ${p.before ?? 10} minuti, alle 16:52` },
    custom: { label: "Promemoria", area: "other", color: "act", icon: "bell", timed: true, params: [["title", "Titolo", "text", "Promemoria"], ["body", "Testo", "text", ""]], sample: (p) => p.body || "Il testo che scrivi." },
    systemHealth: { label: "Problemi del sito e dei dati", area: "other", color: "sys", icon: "pulse", params: [], sample: () => "Salute dall'iPhone: 3 giorni fa" },
  };
  const tColor = (t) => COLOR[t.color || t.area] || COLOR.act;
  const tile = (t) => `<span class="al9-tile" style="--c:${tColor(t)}">${ICON[t.icon]}</span>`;

  /* Migrazione v2: identica a saMigrate del Worker e a NativeAlertsMigration dell'app (test su tutti e tre). */
  function migrate(input) {
    const doc = JSON.parse(JSON.stringify(input || {}));
    if (Number(doc.version) >= 2) return doc;
    const old = Array.isArray(doc.rules) ? doc.rules.filter((r) => r && typeof r === "object") : [];
    const fin = { ...FIN, ...(doc.finance || {}) }, p = doc.prayer || {};
    const weekly = old.filter((r) => r.type === "weeklySummary"), rules = old.filter((r) => r.type !== "weeklySummary");
    const add = (r) => { if (!rules.some((x) => x.id === r.id)) rules.push(r); };
    add({ id: "fin-rhythm", name: "Ritmo sopra la norma", type: "paceAbove", enabled: !!fin.rhythmOn, delivery: "sound", params: { percent: Number(fin.rhythmThreshold) || 10, frequency: Number(fin.frequency ?? 1) } });
    add({ id: "fin-recurring", name: "Spese ricorrenti fuori norma", type: "recurringOver", enabled: !!fin.recurringOn, delivery: "sound", params: { percent: Number(fin.recurringPercent) || 25, euro: Number(fin.recurringEuro) || 15, frequency: Number(fin.frequency ?? 1) } });
    const chosen = { fajr: true, sunrise: false, dhuhr: true, asr: true, maghrib: true, isha: true, ...(p.prayers || {}) };
    add({ id: "prayer", name: "Orari della preghiera", type: "prayerTimes", enabled: !!p.enabled, delivery: p.delivery || "sound", params: { before: Number(p.before ?? 10), prayers: PRAYERS.map(([k]) => k).filter((k) => chosen[k]) } });
    add({ id: "system", name: "Problemi del sito e dei dati", type: "systemHealth", enabled: true, delivery: "quiet", params: {} });
    doc.rules = rules;
    doc.weekly = { enabled: doc.finance ? !!fin.weeklyOn || weekly.some((r) => r.enabled !== false) : true };
    doc.version = 2;
    return doc;
  }
  window.loAlertsMigrate = migrate;

  const ui = { area: "all", edit: null, migrating: false, bannerOff: localStorage.getItem("lo-alerts-banner-off") || "" };
  const doc = () => (hub.alerts && hub.alerts.doc) || migrate({});
  const daysText = (r) => { const d = (r.days || []).map(Number); return !d.length || d.length === 7 ? "ogni giorno" : DAYS.filter(([n]) => d.includes(n)).map(([, l]) => l).join(" "); };
  function detail(r) {
    const t = TYPES[r.type], p = r.params || {};
    if (!t) return "Tipo non gestito qui";
    const freq = (FREQ.find(([v]) => v === String(p.frequency ?? 1)) || FREQ[1])[1].toLowerCase();
    const bits = {
      budgetBelow: `sotto ${p.amount} €`, categoryOver: `${p.category || "?"} oltre ${p.amount} €`, paceAbove: `media 3 mesi oltre +${p.percent}% · al massimo ${freq}`,
      recurringOver: `bollette e abbonamenti oltre +${p.percent}% e +${p.euro} €`, nutritionBelow: `sotto il ${p.percent}% dell'obiettivo`,
      micronutrientBelow: `${p.days || 5} giorni sotto il ${p.percent}%`, custom: p.body || "",
      prayerTimes: `${(p.prayers || []).map((k) => (PRAYERS.find(([x]) => x === k) || [k, k])[1]).join(", ") || "nessuna"} · ${Number(p.before) ? p.before + " minuti prima" : "all'orario"}`,
      systemHealth: "solo quando cambia qualcosa",
    }[r.type] || "";
    const when = t.timed ? `alle ${r.time || "09:00"} · ${daysText(r)}` : "";
    return [AREAS.find(([a]) => a === t.area)[1], bits, when].filter(Boolean).join(" · ");
  }
  const deliveryLabel = (d) => (DELIVERY.find(([k]) => k === d) || DELIVERY[0])[1];

  /* Stato del sistema: scritto dal Cron in doc.system; se il Cron non scrive da 8 ore lo diciamo noi. */
  function system() {
    const s = doc().system;
    if (!s || !Array.isArray(s.checks)) return { checks: [], bad: [], checked: null };
    const checks = s.checks.slice(), checked = Date.parse(s.checked);
    const late = Date.now() - checked > 8 * 3600e3;
    checks.splice(1, 0, { key: "cron", label: "Controllo orario", ok: !late, detail: late ? "fermo da " + Math.floor((Date.now() - checked) / 3600e3) + " ore" : new Date(checked).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) });
    return { checks, bad: checks.filter((c) => !c.ok), checked, key: (s.changedAt || "") + (late ? "-cron" : "") };
  }
  function navDot() {
    const bad = system().bad.length;
    document.querySelectorAll('[data-view="alerts"]').forEach((b) => b.classList.toggle("al9-has-issue", bad > 0));
  }

  async function save(mutate) {
    const next = JSON.parse(JSON.stringify(doc()));
    mutate(next);
    hub.alerts = { ...(hub.alerts || {}), doc: next };
    renderAlerts();
    await hubSave("alerts", next);
    if (hub.alerts && hub.alerts.doc) hub.alerts.doc = migrate(hub.alerts.doc);
    renderAlerts();
  }

  function rowHtml(r) {
    const t = TYPES[r.type] || { label: r.type, area: "other", icon: "bell" };
    return `<div class="al9-row${r.enabled === false ? " off" : ""}"><button type="button" class="al9-main" data-al9-edit="${esc(r.id)}">${tile(t)}<span class="al9-rt"><b>${esc(r.name || t.label)}</b><small>${esc(detail(r))}</small></span></button>
      <span class="al9-badge">${deliveryLabel(r.delivery)}</span><button type="button" class="al9-sw" role="switch" aria-checked="${r.enabled !== false}" data-al9-toggle="${esc(r.id)}" aria-label="${r.enabled !== false ? "Spegni" : "Accendi"} ${esc(r.name)}"><i></i></button></div>`;
  }

  function page() {
    const d = doc(), rules = (d.rules || []).filter((r) => r && TYPES[r.type]);
    const count = (a) => rules.filter((r) => TYPES[r.type].area === a).length;
    const shown = ui.area === "all" ? rules : rules.filter((r) => TYPES[r.type].area === ui.area);
    const sys = system(), weeklyOn = !d.weekly || d.weekly.enabled !== false;
    const banner = sys.bad.length && ui.bannerOff !== sys.key ? `<div class="al9-banner" role="status"><span class="al9-bi">${ICON.pulse}</span><b>${esc(sys.bad.length > 1 ? sys.bad.length + " problemi" : sys.bad[0].label + ": " + sys.bad[0].detail)}</b><span>${esc(sys.bad.length > 1 ? sys.bad.map((c) => c.label + ": " + c.detail).join(" · ") : "")}</span><button type="button" class="al9-x" data-al9-banner-off aria-label="Nascondi">${ICON.x}</button></div>` : "";
    const log = (hub.log || []).slice(0, 4);
    return `<div class="al9">
      <div class="al9-pills"><span><i></i>Solo sull'iPhone</span><span><i></i>Silenzio ${esc(d.quiet?.from || "22:00")}–${esc(d.quiet?.to || "07:00")}</span><span><i></i>Max ${Number(d.maxPerDay) || 6} al giorno</span></div>
      ${hub.error ? `<div class="errorbox">${esc(hub.error)}</div>` : ""}${banner}
      <div class="al9-cols"><div class="al9-col">
        <section class="al9-card"><div class="al9-ct"><h2>I tuoi avvisi <small>${rules.length}</small></h2><button type="button" class="al9-btn pri" data-al9-new>${ICON.plus}Nuovo avviso</button></div>
          <div class="al9-seg" role="tablist"><button type="button" role="tab" aria-selected="${ui.area === "all"}" data-al9-area="all">Tutti <em>${rules.length}</em></button>${AREAS.map(([a, l]) => `<button type="button" role="tab" aria-selected="${ui.area === a}" data-al9-area="${a}">${l} <em>${count(a)}</em></button>`).join("")}</div>
          <div class="al9-rows">${shown.length ? shown.map(rowHtml).join("") : `<p class="al9-empty">Nessun avviso qui.</p>`}</div>
        </section></div>
      <div class="al9-col">
        <section class="al9-card"><div class="al9-ct"><h2>Riepilogo della settimana</h2><button type="button" class="al9-sw" role="switch" aria-checked="${weeklyOn}" data-al9-weekly aria-label="Riepilogo della settimana"><i></i></button></div>
          <div class="al9-kv"><span>Lunedì, alla prima apertura</span><button type="button" class="al9-btn" data-al9-weekly-open>Vedi l'ultimo</button></div></section>
        <section class="al9-card"><div class="al9-ct"><h2>Limiti</h2></div>
          <label class="al9-kv"><span>Silenzio</span><span class="al9-pair"><input type="time" data-al9-quiet="from" value="${esc(d.quiet?.from || "22:00")}" aria-label="Silenzio dalle"><em>–</em><input type="time" data-al9-quiet="to" value="${esc(d.quiet?.to || "07:00")}" aria-label="Silenzio alle"></span></label>
          <label class="al9-kv"><span>Al massimo al giorno</span><input type="number" min="1" max="20" class="al9-num" data-al9-max value="${Number(d.maxPerDay) || 6}"></label></section>
        <section class="al9-card"><div class="al9-ct"><h2>Stato del sistema</h2><small>${sys.checked ? "controllato " + new Date(sys.checked).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "in attesa del primo controllo"}</small></div>
          ${sys.checks.map((c) => `<div class="al9-chk${c.ok ? "" : " bad"}"><i></i><span>${esc(c.label)}</span><small>${esc(c.detail)}</small></div>`).join("")}</section>
        <section class="al9-card"><div class="al9-ct"><h2>Arrivati sull'iPhone</h2><button type="button" class="al9-btn" data-al9-reload>Aggiorna</button></div>
          ${log.length ? log.map((x) => `<div class="al9-kv al9-log"><span><b>${esc(x.title)}</b><small>${esc(x.body)}</small></span><small>${esc(new Date(x.at).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))}</small></div>`).join("") : `<p class="al9-empty">Ancora nessun avviso mostrato.</p>`}</section>
      </div></div></div>`;
  }

  /* Popup Nuovo / Modifica. */
  function field([k, label, kind, def, unit], p) {
    const v = p[k] ?? def;
    if (String(kind).startsWith("select:")) return `<label class="al9-in">${esc(label)}<select name="p_${k}">${kind.slice(7).split(",").map((o) => { const [ov, ol] = o.split("="); return `<option value="${esc(ov)}" ${String(v) === ov ? "selected" : ""}>${esc(ol)}</option>`; }).join("")}</select></label>`;
    return `<label class="al9-in">${esc(label)}<span class="al9-unit"><input name="p_${k}" type="${kind}" ${kind === "number" ? 'step="any" inputmode="decimal"' : 'maxlength="140"'} value="${esc(v)}">${unit ? `<em>${esc(unit)}</em>` : ""}</span></label>`;
  }
  function modalHtml(open) {
    const r = ui.edit, t = TYPES[r.type], p = r.params || {}, isNew = !r.id;
    const types = Object.entries(TYPES).map(([k, x]) => `<button type="button" class="al9-type" aria-pressed="${k === r.type}" data-al9-type="${k}">${tile(x)}<span>${esc(x.label)}</span></button>`).join("");
    const extra = r.type === "prayerTimes"
      ? `<label class="al9-in">Avvisami<select name="p_before">${[0, 5, 10, 15, 20, 30].map((m) => `<option value="${m}" ${Number(p.before ?? 10) === m ? "selected" : ""}>${m ? m + " minuti prima" : "all'orario"}</option>`).join("")}</select></label>
         <div class="al9-in wide">Quali<div class="al9-chips">${PRAYERS.map(([k, l]) => `<label class="al9-chip"><input type="checkbox" name="prayer" value="${k}" ${(p.prayers || []).includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></div>` : "";
    const when = t.timed ? `<label class="al9-in">Ora<input type="time" name="time" value="${esc(r.time || "09:00")}" required></label>
      <div class="al9-in wide">Giorni<div class="al9-chips">${DAYS.map(([n, l]) => `<label class="al9-chip day"><input type="checkbox" name="day" value="${n}" ${!(r.days || []).length || r.days.map(Number).includes(n) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></div>` : "";
    return `<div class="al9-dim${open ? " in" : ""}" data-al9-close-bg><form class="al9-modal" id="al9-form" role="dialog" aria-modal="true" aria-labelledby="al9-title">
      <div class="al9-mh">${isNew ? "" : tile(t)}<h3 id="al9-title">${isNew ? "Nuovo avviso" : esc(r.name || t.label)}</h3>${isNew ? "" : `<button type="button" class="al9-sw" role="switch" aria-checked="${r.enabled !== false}" data-al9-form-toggle aria-label="Attivo"><i></i></button>`}<button type="button" class="al9-x" data-al9-close aria-label="Chiudi">${ICON.x}</button></div>
      <div class="al9-lbl">Cosa controllare</div><div class="al9-types">${types}</div>
      <div class="al9-lbl">Dettagli</div>
      <div class="al9-grid"><label class="al9-in">Nome<input name="name" maxlength="60" required value="${esc(r.name || t.label)}"></label>${t.params.map((f) => field(f, p)).join("")}${extra}${when}</div>
      <div class="al9-lbl">Come arriva</div><div class="al9-segw" role="radiogroup">${DELIVERY.map(([k, l]) => `<label><input type="radio" name="delivery" value="${k}" ${(r.delivery || "sound") === k ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>
      <div class="al9-lbl">Anteprima</div><div class="al9-notif"><span class="al9-app">LO</span><div><b><span data-al9-pv-title>${esc(r.name || t.label)}</span><em>${t.timed ? esc(r.time || "09:00") : "adesso"}</em></b><p data-al9-pv-body>${esc(t.sample(p))}</p></div></div>
      <div class="al9-mf">${isNew ? "" : `<button type="button" class="al9-btn dan" data-al9-delete>Elimina</button>`}<span></span><button type="button" class="al9-btn" data-al9-close>Annulla</button><button type="submit" class="al9-btn pri">${isNew ? "Crea avviso" : "Salva"}</button></div>
    </form></div>`;
  }
  function readForm(form) {
    const r = ui.edit, t = TYPES[r.type], f = new FormData(form), params = { ...(r.type === ui.editType ? r.params || {} : {}) };
    for (const [k, , kind] of t.params) { const v = f.get("p_" + k); params[k] = kind === "number" || k === "frequency" ? Number(String(v).replace(",", ".")) || 0 : String(v || "").trim(); }
    if (r.type === "prayerTimes") { params.before = Number(f.get("p_before")) || 0; params.prayers = f.getAll("prayer").map(String); }
    const out = { ...r, name: String(f.get("name") || "").trim() || t.label, params, delivery: String(f.get("delivery") || "sound") };
    if (t.timed) { out.time = String(f.get("time") || "09:00"); const d = f.getAll("day").map(Number); out.days = d.length ? d : DAYS.map(([n]) => n); } else { delete out.time; delete out.days; }
    return out;
  }
  function openModal(rule) {
    ui.edit = rule; ui.editType = rule.type;
    document.querySelector(".al9-dim")?.remove();
    document.body.insertAdjacentHTML("beforeend", modalHtml());
    const form = document.getElementById("al9-form");
    requestAnimationFrame(() => document.querySelector(".al9-dim")?.classList.add("in"));
    (form.querySelector('[aria-pressed="true"]') || form.querySelector("input,button")).focus({ preventScroll: true });
  }
  function closeModal() { const d = document.querySelector(".al9-dim"); ui.edit = null; if (d) { d.classList.remove("in"); setTimeout(() => d.remove(), 160); } }
  function refreshPreview(form) {
    const r = readForm(form), t = TYPES[r.type];
    form.querySelector("[data-al9-pv-title]").textContent = r.name;
    form.querySelector("[data-al9-pv-body]").textContent = t.sample(r.params);
  }

  renderAlerts = function () {
    const root = document.getElementById("alerts");
    if (!root) return;
    if ((!hub.alerts || !hub.log) && !hub.busy) hubLoad(true);
    if (!hub.alerts) { root.innerHTML = `<p class="al9-empty">Caricamento degli avvisi…</p>`; return; }
    if (!hub.alerts.doc || !(Number(hub.alerts.doc.version) >= 2)) {
      hub.alerts.doc = migrate(hub.alerts.doc);
      if (!ui.migrating) { ui.migrating = true; hubSave("alerts", hub.alerts.doc).finally(() => { ui.migrating = false; }); }
    }
    root.innerHTML = page();
    navDot();
  };

  document.addEventListener("click", (e) => {
    const t = e.target.closest ? e.target : null; if (!t) return;
    const q = (s) => t.closest(s);
    if (q("[data-al9-new]")) { openModal({ id: "", type: "categoryOver", enabled: true, time: "19:00", days: [], params: {}, delivery: "sound" }); return; }
    const ed = q("[data-al9-edit]"); if (ed) { const r = (doc().rules || []).find((x) => x.id === ed.dataset.al9Edit); if (r) openModal(JSON.parse(JSON.stringify(r))); return; }
    const tg = q("[data-al9-toggle]"); if (tg) { const id = tg.dataset.al9Toggle; save((d) => { const r = d.rules.find((x) => x.id === id); if (r) r.enabled = r.enabled === false; }); return; }
    const ar = q("[data-al9-area]"); if (ar) { ui.area = ar.dataset.al9Area; renderAlerts(); return; }
    if (q("[data-al9-weekly]")) { save((d) => { d.weekly = { ...(d.weekly || {}), enabled: !(d.weekly && d.weekly.enabled !== false) }; }); return; }
    if (q("[data-al9-weekly-open]")) { if (typeof window.loWeekly === "function") window.loWeekly(true); return; }
    if (q("[data-al9-reload]")) { hub.alerts = null; hubLoad(true); return; }
    if (q("[data-al9-banner-off]")) { ui.bannerOff = system().key; localStorage.setItem("lo-alerts-banner-off", ui.bannerOff); renderAlerts(); return; }
    if (!ui.edit) return;
    if (q("[data-al9-close]") || (t.matches("[data-al9-close-bg]"))) { closeModal(); return; }
    const ty = q("[data-al9-type]"); if (ty) { const form = document.getElementById("al9-form"), cur = readForm(form), next = ty.dataset.al9Type, keepName = cur.name !== TYPES[cur.type].label;
      ui.edit = { ...cur, type: next, name: keepName ? cur.name : TYPES[next].label, params: next === ui.editType ? ui.edit.params : {}, time: cur.time || "09:00", days: cur.days || [] };
      const scroll = form.scrollTop; document.querySelector(".al9-dim").outerHTML = modalHtml(true); const f2 = document.getElementById("al9-form"); f2.scrollTop = scroll; f2.querySelector(`[data-al9-type="${next}"]`).focus({ preventScroll: true }); return; }
    const ft = q("[data-al9-form-toggle]"); if (ft) { ui.edit.enabled = ui.edit.enabled === false; ft.setAttribute("aria-checked", String(ui.edit.enabled !== false)); return; }
    if (q("[data-al9-delete]")) { const id = ui.edit.id; if (!confirm("Eliminare «" + (ui.edit.name || "questo avviso") + "»?")) return; closeModal(); save((d) => { d.rules = d.rules.filter((x) => x.id !== id); }); }
  });
  document.addEventListener("input", (e) => { const f = e.target.closest && e.target.closest("#al9-form"); if (f) refreshPreview(f); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && ui.edit) closeModal(); });
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "al9-form") return;
    e.preventDefault();
    const rule = readForm(e.target);
    if (!rule.id) rule.id = "rule-" + Date.now().toString(36);
    closeModal();
    save((d) => { const i = d.rules.findIndex((x) => x.id === rule.id); if (i >= 0) d.rules[i] = rule; else d.rules.push(rule); });
  });
  document.addEventListener("change", (e) => {
    const t = e.target; if (!t.matches) return;
    if (t.matches("[data-al9-quiet]")) { const k = t.dataset.al9Quiet, v = t.value; save((d) => { d.quiet = { ...(d.quiet || {}), [k]: v }; }); }
    if (t.matches("[data-al9-max]")) { const v = Math.max(1, Math.min(20, Math.round(Number(t.value) || 6))); save((d) => { d.maxPerDay = v; }); }
  });

  /* Riepilogo del lunedì: una volta a settimana, alla prima apertura da lunedì in poi; la finestra la disegna window.loWeekly. */
  function isoWeek(date) { const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())); const n = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - n); const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return d.getUTCFullYear() + "-W" + String(Math.ceil(((d - y) / 864e5 + 1) / 7)).padStart(2, "0"); }
  window.loWeeklyDue = (docValue, seen, now = new Date()) => !!docValue && Number(docValue.version) >= 2 && !(docValue.weekly && docValue.weekly.enabled === false) && seen !== isoWeek(now);
  window.loIsoWeek = isoWeek;
  async function weeklyGate() {
    if (typeof window.loWeekly !== "function") return;
    try {
      const r = hub.alerts || await workerRequest("getSettings", ["alerts"]);
      const d = migrate(r.doc || {}), seen = localStorage.getItem("lo-weekly-seen");
      if (!window.loWeeklyDue(d, seen)) return;
      localStorage.setItem("lo-weekly-seen", isoWeek(new Date()));
      window.loWeekly(true);
    } catch { /* senza rete: ci riprova alla prossima apertura */ }
  }
  async function systemPeek() {
    try { if (!hub.alerts) { const r = await workerRequest("getSettings", ["alerts"]); if (!hub.alerts) hub.alerts = { ...r, doc: migrate(r.doc || {}) }; } navDot(); } catch { /* niente */ }
  }
  const start = () => setTimeout(() => { systemPeek().then(weeklyGate); }, 1200);
  if (document.readyState === "complete") start(); else window.addEventListener("load", start, { once: true });
  if (document.getElementById("alerts")?.classList.contains("active")) renderAlerts();
})();
