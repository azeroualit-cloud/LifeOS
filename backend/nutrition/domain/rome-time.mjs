import { civilDay, romeDay } from '../../common/civil-date.mjs';
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// Italy 2000-2099, explicit DST overlap rejection rather than silently selecting the wrong hour.
export function romeInstant(inputDay, time) {
	const day = civilDay(inputDay);
	if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Invalid diary time');
	const naive = Date.parse(day + 'T' + time + ':00Z');
	const choices = [1, 2].map((h) => new Date(naive - h * 3600000)).filter((d) => romeDay(d) === day && clock.format(d) === time);
	if (choices.length !== 1) throw Error('Invalid or ambiguous diary time');
	return choices[0].toISOString();
}
