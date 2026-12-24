import { readTdee } from './tdee-http.mjs';
import { weightForecast } from './weight-forecast.mjs';
import { json, problem } from '../common/http.mjs';
export async function handleSimulation(request, { DB, principal, ledgerScope }) {
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	const p = new URL(request.url).searchParams;
	try {
		const rawIntake = p.get('intake'),
			rawWeeks = p.get('weeks');
		if (!rawIntake || !rawWeeks) throw Error('Invalid simulation');
		const intake = Number(rawIntake),
			weeks = Number(rawWeeks);
		if (!Number.isFinite(intake) || intake < 800 || intake > 6000 || !Number.isInteger(weeks) || weeks < 1 || weeks > 26)
			throw Error('Invalid simulation');
		const t = await readTdee(DB, principal, ledgerScope, p.get('day'));
		return json({
			day: t.day,
			criteria: t.criteria,
			baseline: t.estimate?.lastDate ?? null,
			points: weightForecast(t.estimate, intake, weeks),
			intake,
			weeks,
			kind: 'conditional-model-not-recommendation',
		});
	} catch (e) {
		return /^Invalid (simulation|date)$/.test(e.message) ? problem('Invalid simulation', 400) : problem('Simulation unavailable', 503);
	}
}
