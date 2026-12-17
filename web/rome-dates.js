// Construct once for the diary, reports and calendar, including DST conversions.
const romeDate = new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit" });
const romeTime = new Intl.DateTimeFormat("it-IT", { timeZone:"Europe/Rome",hour:"2-digit",minute:"2-digit" });
const romeParts = new Intl.DateTimeFormat("en-GB", { timeZone:"Europe/Rome",hour12:false,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit" });
const fdRomeDay = (d = new Date()) => romeDate.format(d);
const fdRomeTime = iso => romeTime.format(new Date(iso));
