function habitClock111(at) {
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(at));
  const parts = Object.fromEntries(local.map(p => [p.type, p.value]));
  const today = [parts.year, parts.month, parts.day].join("-");
  const yesterday = new Date(Date.parse(today + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);
  return {today, yesterday, hour: Number(parts.hour)};
}

function habitDate111(clock, night) {
  return clock.hour < (night ? 7 : 5) ? clock.yesterday : clock.today;
}
