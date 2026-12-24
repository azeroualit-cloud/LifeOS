import { readBudgetInputs } from '../finance-budget/infrastructure/read.mjs';
import { projectBalances } from './balances.mjs';
import { scenarioHistory } from './forecast-history.mjs';
import { forecastScenario } from './forecast-scenario.mjs';
import { forecastSchedule } from './forecast-schedule.mjs';
import { readForecastSettings } from './forecast-settings.mjs';
import { romeDay } from '../common/civil-date.mjs';
import { json, problem } from '../common/http.mjs';
export async function handleForecast(request, { DB, principal, ledgerScope }) {
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	try {
		const today = romeDay(),
			config = await readForecastSettings(DB, principal, ledgerScope);
		const data = await readBudgetInputs(DB, principal, today.slice(0, 7), ledgerScope, today);
		if (!data) return problem('Forecast unavailable', 503);
		const fresh = await readForecastSettings(DB, principal, ledgerScope);
		if (fresh.token !== config.token) return problem('Forecast changed; retry', 409);
		const startingCents = projectBalances(data.overview.balances).find((x) => x.account === 'Trade Republic')?.cents ?? null;
		const schedule = forecastSchedule(data, today, config.settings.horizon);
		const result = forecastScenario({
			startingCents,
			today,
			settings: config.settings,
			history: scenarioHistory(data, today),
			payments: schedule.payments,
			scheduleComplete: schedule.complete,
		});
		return json({ ...result, scheduleIssues: schedule.issues, obligations: schedule.payments, settingsToken: config.token });
	} catch {
		return problem('Forecast unavailable', 503);
	}
}
