function salaryCompetence(history, movements, todayDay, dateIso_, number_, isSalaryMovement) {
  const slips = new Map(history.filter(r => r.source !== "movement").map(r => [r.month, r]));
  const estimates = new Map(), seen = new Set(), regular = new Set(), credits = [];
  for (const r of movements) {
    if (r[4] !== "Trade Republic" || r[7] !== "Eseguito" || r[6] === "Trasferimento" || !isSalaryMovement(r)) continue;
    const day = dateIso_(r[1]), cents = Math.round(number_(r[3]) * 100);
    const id = r[19] || r[14] || r;
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || day > todayDay || !(cents > 0) || seen.has(id)) continue;
    seen.add(id);
    const paid = day.slice(0, 7);
    const namedExtra = /tredicesima|quattordicesima|1[34](?:ma|esima|ª)/i.test([r[2], r[11], r[12]].join(" "));
    if (!namedExtra && +day.slice(8) <= 15) regular.add(paid);
    credits.push({paid, day, cents, namedExtra});
  }
  for (const {paid, day, cents, namedExtra} of credits) {
    const previous = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 2, 1)).toISOString().slice(0, 7);
    const extra = namedExtra || (regular.has(paid) && +day.slice(8) > 15 && /-(06|12)$/.test(paid));
    const month = extra || +day.slice(8) > 15 ? paid : previous;
    if ((extra || +day.slice(8) > 15) && Math.round(slips.get(previous)?.additional * 100) === cents) continue;
    const slip = slips.get(month);
    if (slip && (extra ? slip.additional : slip.base) > 0) continue;
    const row = estimates.get(month) || {month, base: 0, additional: 0};
    row[extra ? "additional" : "base"] += cents;
    estimates.set(month, row);
  }
  for (const [month, row] of estimates) {
    const slip = slips.get(month);
    slips.set(month, {...(slip || {month, gross: 0, source: "movement"}),
      base: slip?.base || row.base / 100, additional: slip?.additional || row.additional / 100});
  }
  return [...slips.values()].map(r => r.additional > 0 && !r.base ? {...r, partial: true} : r)
    .sort((a, b) => a.month.localeCompare(b.month));
}
