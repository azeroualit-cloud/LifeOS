/* SERVER-ALERTS-100 (5/12): regole di avviso valutate dal Worker, per l'iPhone senza nuove IPA a ogni regola.
   Il Worker (ogni ora, Cron Trigger) legge le regole del documento «alerts», calcola i messaggi e li scrive in doc.inbox:
   {generated, items:[{id, rule, at (ISO), title, body, delivery, expires}]}. L'app li programma come notifiche locali.
   L'app vecchia ignora inbox e le regole di tipo sconosciuto: compatibilità piena. Tipi: micronutrientBelow.
   Dati: diario alimentare (web_food_diary, app.nutrientValues: assente = ignoto, non zero). Riferimenti = quelli del sito (FD_MICRO_REF). */
const SA_REF = { vitaminC: 105, zinc: 12, vitaminA: 750, vitaminD: 15, vitaminE: 13, vitaminK: 135, vitaminB1: 1, vitaminB2: 1.6, vitaminB3: 18, vitaminB5: 5,
  vitaminB6: 1.6, folate: 330, vitaminB12: 4, calcium: 950, chloride: 2300, copper: 1.4, iron: 10, iodine: 150, magnesium: 350, manganese: 2.5, phosphorus: 550,
  potassium: 3500, selenium: 55, ala: 1250, epaDha: 250 };
const SA_LABEL = { vitaminD: "Vit. D", vitaminC: "Vit. C", vitaminA: "Vit. A", vitaminE: "Vit. E", vitaminK: "Vit. K", vitaminB1: "Vit. B1", vitaminB2: "Vit. B2", vitaminB3: "Vit. B3", vitaminB5: "Vit. B5", vitaminB6: "Vit. B6", vitaminB12: "Vit. B12",
  folate: "Folati", calcium: "Calcio", iron: "Ferro", magnesium: "Magnesio", zinc: "Zinco", potassium: "Potassio", iodine: "Iodio", selenium: "Selenio", copper: "Rame", manganese: "Manganese", phosphorus: "Fosforo", chloride: "Cloruro", ala: "ALA", epaDha: "EPA + DHA" };
const SA_DAY = /^\d{4}-\d{2}-\d{2}$/;
function saRomeDay(date) { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(date); }
function saShift(day, n) { const t = new Date(day + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
/** Istante UTC di «day HH:MM» a Roma (gestisce ora legale). */
function saRomeInstant(day, time) {
  const [h, m] = String(time || "09:00").split(":").map((x) => Number(x) || 0);
  const guess = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), h, m);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  const seen = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return new Date(guess - (seen - guess));
}
function saAmount(v) { const n = Number(v && typeof v === "object" ? v.amount : v); return Number.isFinite(n) && n > 0 ? n : null; }
function saValue(values, k) {
  const one = (x) => saAmount(values[x]);
  if (k === "vitaminK") return one("vitaminK") ?? (one("vitaminK1") != null || one("vitaminK2") != null ? (one("vitaminK1") || 0) + (one("vitaminK2") || 0) : null);
  if (k === "epaDha") return one("epa") != null || one("dha") != null ? (one("epa") || 0) + (one("dha") || 0) : null;
  if (k === "folate") return one("folate") ?? one("folateMass");
  return one(k);
}
function saParse(text) { try { const v = JSON.parse(text || "{}"); return v && typeof v === "object" && v.nutrientValues && typeof v.nutrientValues === "object" ? v.nutrientValues : {}; } catch { return {}; } }
/** Per ogni nutriente: percentuale del riferimento negli ultimi `days` giorni CON diario che terminano ieri (entro 2×days giorni). Pura, testata. */
function saMicroState(rows, today, days, refs) {
  const byDay = new Map();
  let meals = 0, withData = 0;
  for (const r of rows) {
    if (!SA_DAY.test(String(r.day)) || r.day >= today || r.day < saShift(today, -2 * days)) continue;
    const values = saParse(r.app);
    (byDay.get(r.day) || byDay.set(r.day, []).get(r.day)).push(values);
  }
  const logged = [...byDay.keys()].sort().reverse().slice(0, days);
  if (logged.length < days) return { ok: false, reason: "pochi giorni con diario", logged: logged.length };
  for (const d of logged) for (const v of byDay.get(d)) { meals++; if (Object.keys(v).some((k) => saAmount(v[k]) != null)) withData++; }
  if (!meals || withData / meals < 0.7) return { ok: false, reason: "dati micronutrienti scarsi", logged: logged.length };
  const out = {};
  for (const k of Object.keys(refs)) {
    const perDay = logged.map((d) => byDay.get(d).reduce((s, v) => s + (saValue(v, k) || 0), 0));
    const known = logged.some((d) => byDay.get(d).some((v) => saValue(v, k) != null));
    out[k] = { known, pct: perDay.map((x) => x / refs[k] * 100) };
  }
  return { ok: true, logged: logged.length, nutrients: out };
}
function saMicroRule(rule, state) {
  if (!state.ok) return null;
  const p = rule.params || {}, limit = Math.max(10, Math.min(100, Number(p.percent) || 50)), want = String(p.nutrient || "any");
  const hits = Object.entries(state.nutrients).filter(([k, v]) => (want === "any" || want === k) && v.known && v.pct.every((x) => x < limit))
    .map(([k, v]) => ({ k, avg: v.pct.reduce((a, b) => a + b, 0) / v.pct.length })).sort((a, b) => a.avg - b.avg);
  if (!hits.length) return null;
  const n = state.logged, list = hits.slice(0, 3).map((h) => `${SA_LABEL[h.k] || h.k} ${Math.round(h.avg)}%`).join(", ");
  return { title: rule.name || "Micronutrienti bassi", body: `Negli ultimi ${n} giorni con diario: ${list} del riferimento${hits.length > 3 ? ` (e altri ${hits.length - 3})` : ""}. Apri Nutrizione per i dettagli.` };
}
function saWeekdayOk(rule, day) {
  const allowed = Array.isArray(rule.days) ? rule.days.map(Number) : [];
  if (!allowed.length) return true;
  const w = new Date(day + "T12:00:00Z").getUTCDay();
  return allowed.includes(w === 0 ? 7 : w);
}
function saQuiet(time, quiet) { const f = quiet && quiet.from, t = quiet && quiet.to; if (!f || !t || f === t) return false; return f < t ? time >= f && time < t : time >= f || time < t; }
/** Messaggi pronti per le prossime 24 ore. Pura: `rows` = voci del diario degli ultimi giorni, `goals` = obiettivi micro dell'utente. */
function saPlan(doc, rows, goals, now) {
  const today = saRomeDay(now), refs = { ...SA_REF };
  for (const k of Object.keys(refs)) { const g = Number(goals && goals[k]); if (g > 0) refs[k] = g; }
  const items = [], cache = new Map();
  for (const rule of Array.isArray(doc.rules) ? doc.rules : []) {
    if (!rule || rule.enabled === false || rule.type !== "micronutrientBelow") continue;
    const time = /^\d{2}:\d{2}$/.test(rule.time || "") ? rule.time : "20:00";
    if (saQuiet(time, doc.quiet)) continue;
    let day = today, at = saRomeInstant(day, time);
    if (at <= now) { day = saShift(today, 1); at = saRomeInstant(day, time); }
    if (!saWeekdayOk(rule, day)) continue;
    const days = Math.max(2, Math.min(14, Math.floor(Number(rule.params && rule.params.days) || 5)));
    if (!cache.has(days)) cache.set(days, saMicroState(rows, today, days, refs));
    const msg = saMicroRule(rule, cache.get(days));
    if (!msg) continue;
    items.push({ id: "srv-" + String(rule.id || "r").slice(0, 40) + "-" + day, rule: String(rule.id || ""), at: at.toISOString(), title: msg.title, body: msg.body,
      delivery: rule.delivery || "sound", expires: new Date(at.getTime() + 18 * 3600e3).toISOString() });
  }
  const per = Math.max(1, Math.min(20, Number(doc.maxPerDay) || 6));
  return items.slice(0, per);
}
/* ALERTS-UNIFIED-2026-12-14 (Nas: «tutti gli avvisi devono essere modificabili sia dal sito sia dall'app»): niente avvisi fissi.
   Il documento passa alla versione 2: gli avvisi della Finanza dell'app (doc.finance) e le preghiere (doc.prayer) diventano regole
   normali in doc.rules; il riepilogo della settimana non è più una notifica ma una finestra (doc.weekly). Stessa migrazione nel sito
   e nell'app (pura, testata); i campi vecchi restano nel documento per l'app 108 ma i lettori della v2 li ignorano. */
const SA_FIN = { rhythmOn: true, rhythmThreshold: 10, recurringOn: true, recurringPercent: 25, recurringEuro: 15, weeklyOn: true, weeklyHour: 9, frequency: 1 };
const SA_PRAYERS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"];
function saMigrate(input) {
  const doc = input && typeof input === "object" ? JSON.parse(JSON.stringify(input)) : {};
  if (Number(doc.version) >= 2) return doc;
  const old = Array.isArray(doc.rules) ? doc.rules.filter((r) => r && typeof r === "object") : [];
  const fin = { ...SA_FIN, ...(doc.finance || {}) }, p = doc.prayer || {};
  const weekly = old.filter((r) => r.type === "weeklySummary");
  const rules = old.filter((r) => r.type !== "weeklySummary");
  const add = (r) => { if (!rules.some((x) => x.id === r.id)) rules.push(r); };
  add({ id: "fin-rhythm", name: "Ritmo sopra la norma", type: "paceAbove", enabled: !!fin.rhythmOn, delivery: "sound", params: { percent: Number(fin.rhythmThreshold) || 10, frequency: Number(fin.frequency ?? 1) } });
  add({ id: "fin-recurring", name: "Spese ricorrenti fuori norma", type: "recurringOver", enabled: !!fin.recurringOn, delivery: "sound", params: { percent: Number(fin.recurringPercent) || 25, euro: Number(fin.recurringEuro) || 15, frequency: Number(fin.frequency ?? 1) } });
  const chosen = { fajr: true, sunrise: false, dhuhr: true, asr: true, maghrib: true, isha: true, ...(p.prayers || {}) };
  add({ id: "prayer", name: "Orari della preghiera", type: "prayerTimes", enabled: !!p.enabled, delivery: p.delivery || "sound", params: { before: Number(p.before ?? 10), prayers: SA_PRAYERS.filter((k) => chosen[k]) } });
  add({ id: "system", name: "Problemi del sito e dei dati", type: "systemHealth", enabled: true, delivery: "quiet", params: {} });
  doc.rules = rules;
  doc.weekly = { enabled: doc.finance ? !!fin.weeklyOn || weekly.some((r) => r.enabled !== false) : true };
  doc.version = 2;
  return doc;
}
/* HEALTH-CHECKS-NOSPAM-2026-12-14: controlli del sistema calcolati dal Cron. Avvisano solo quando lo stato cambia (changedAt):
   il sito mostra un solo riquadro, l'iPhone riceve al massimo una notifica per cambio, se la regola «systemHealth» è accesa. */
const SA_HEALTH_STALE_DAYS = 3;
function saSystem(prev, facts, now) {
  const checks = [
    { key: "server", label: "Sito e server", ok: true, detail: "risponde" },
    { key: "alerts", label: "Avvisi del server", ok: !facts.alertsError, detail: facts.alertsError ? "errore: " + String(facts.alertsError).slice(0, 80) : "ok" },
  ];
  if (facts.healthReceived != null) {
    const days = Math.floor((now.getTime() - facts.healthReceived) / 864e5);
    checks.push({ key: "health", label: "Salute dall'iPhone", ok: days < SA_HEALTH_STALE_DAYS, detail: days < 1 ? "oggi" : days === 1 ? "ieri" : days + " giorni fa", since: new Date(facts.healthReceived).toISOString() });
  }
  const bad = checks.filter((c) => !c.ok).map((c) => c.key).sort().join(",");
  const old = prev && typeof prev === "object" ? prev : {};
  const changed = bad !== String(old.bad ?? "");
  return { checked: now.toISOString(), checks, bad, changedAt: changed ? now.toISOString() : old.changedAt || now.toISOString() };
}
/** Notifica unica per un problema nuovo (ultime 2 ore), solo se la regola è accesa. Pura. */
function saSystemItem(doc, system, now) {
  const rule = (doc.rules || []).find((r) => r && r.type === "systemHealth" && r.enabled !== false);
  if (!rule || !system.bad || now.getTime() - Date.parse(system.changedAt) > 2 * 3600e3) return null;
  const bad = system.checks.filter((c) => !c.ok);
  let at = new Date(now.getTime() + 2 * 60e3);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(at);
  if (saQuiet(time, doc.quiet)) { const to = (doc.quiet && doc.quiet.to) || "07:00"; let day = saRomeDay(at); if (time >= to) day = saShift(day, 1); at = saRomeInstant(day, to); }
  return { id: "srv-system-" + system.changedAt.replace(/[^0-9]/g, "").slice(0, 12), rule: String(rule.id || "system"), at: at.toISOString(),
    title: bad.length > 1 ? bad.length + " problemi in LifeOS" : bad[0].label + ": " + bad[0].detail, body: bad.map((c) => c.label + ": " + c.detail).join(" · "),
    delivery: rule.delivery || "quiet", expires: new Date(at.getTime() + 18 * 3600e3).toISOString() };
}
/** Cron: migra il documento alla v2, aggiorna controlli del sistema e doc.inbox; scrive con controllo di concorrenza su `modified`. */
async function runServerAlerts(env, now = new Date()) {
  const row = await env.DB.prepare("SELECT doc, modified FROM web_settings WHERE key = 'alerts'").first();
  let doc; try { doc = JSON.parse((row && row.doc) || "{}"); } catch { return { written: false, reason: "documento illeggibile" }; }
  const before = JSON.stringify(doc);
  doc = saMigrate(doc);
  const facts = { alertsError: null, healthReceived: null };
  let items = [];
  try {
    if (doc.rules.some((r) => r && r.enabled !== false && r.type === "micronutrientBelow")) {
      const today = saRomeDay(now), from = saShift(today, -29);
      const { results } = await env.DB.prepare("SELECT day, app FROM web_food_diary WHERE deleted = 0 AND day >= ? AND day < ? ORDER BY day LIMIT 5000").bind(from, today).all();
      let goals = {};
      try { const g = await env.DB.prepare("SELECT doc FROM web_settings WHERE key = 'nutrition-goals'").first(); goals = (g && JSON.parse(g.doc || "{}").micro) || {}; } catch { goals = {}; }
      items = saPlan(doc, results || [], goals, now);
    }
  } catch (error) { facts.alertsError = (error && error.message) || "errore"; }
  try { const h = await env.DB.prepare("SELECT MAX(received) AS r FROM web_health_samples").first(); if (h && Number(h.r) > 0) facts.healthReceived = Number(h.r); } catch { /* tabella non ancora creata dall'app */ }
  doc.system = saSystem(doc.system, facts, now);
  const sys = saSystemItem(doc, doc.system, now);
  if (sys) items.push(sys);
  const old = doc.inbox && Array.isArray(doc.inbox.items) ? doc.inbox.items : [];
  const same = (a, b) => { const x = JSON.parse(a), y = JSON.parse(b); for (const d of [x, y]) { if (d.system) delete d.system.checked; if (d.inbox) delete d.inbox.generated; } return JSON.stringify(x) === JSON.stringify(y); };
  if (JSON.stringify(items) !== JSON.stringify(old)) doc.inbox = { generated: now.toISOString(), items };
  const prevChecked = Date.parse((JSON.parse(before).system || {}).checked || "") || 0;
  if (row && same(before, JSON.stringify(doc)) && now.getTime() - prevChecked < 6 * 3600e3) return { written: false, items: items.length, bad: doc.system.bad };
  const modified = Math.max(Number(row ? row.modified : 0) + 1, now.getTime());
  const r = row
    ? await env.DB.prepare("UPDATE web_settings SET doc = ?, modified = ? WHERE key = 'alerts' AND modified = ?").bind(JSON.stringify(doc), modified, Number(row.modified)).run()
    : await env.DB.prepare("INSERT OR IGNORE INTO web_settings(key, doc, modified) VALUES ('alerts', ?, ?)").bind(JSON.stringify(doc), modified).run();
  const changed = r && r.meta ? r.meta.changes : 1;
  return { written: changed > 0, items: items.length, conflict: changed === 0, bad: doc.system.bad };
}
