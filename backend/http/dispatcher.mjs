import { handleImport } from '../imports/http.mjs';
import { handleBloomTools } from '../bloom/application/tools.mjs';
import { handleSimulation } from '../health/simulation-http.mjs';
import { handleHistory } from '../finance-overview/financial-history.mjs';
import { handleTdee } from '../health/tdee-http.mjs';
import { handleLegacyExtras } from '../finance-overview/legacy-extra-status.mjs';
import { handleAdmin } from '../admin/http.mjs';
import { handleLinkPreview } from '../bloom/application/link-preview.mjs';
import { handleDesk } from '../finance-catalog/http/desk.mjs';
import { handleForecast } from '../finance-overview/forecast-http.mjs';
import { handlePlanningSettings } from '../finance-overview/settings-http.mjs';
import { handleCategoryUsage } from '../finance-catalog/http/category-usage.mjs';
import { handleBudgetSettings } from '../finance-budget/http/settings.mjs';
import { handleWebLayout } from '../preferences/web-layout-http.mjs';
import { handleAppLayout } from '../preferences/app-layout-http.mjs';
import { handleCustomDrafts } from '../alerts/custom-http.mjs';
import { handleAlertSettings } from '../alerts/settings-http.mjs';
import { handleStacks } from '../nutrition/http/stacks.mjs';
import { handleGoals } from '../nutrition/http/goals.mjs';
import { handlePersonalEvents } from '../personal-events/read.mjs';
import { problem } from '../common/http.mjs';
import { handleFinance } from '../finance-catalog/http/finance.mjs';
import { handleActivities } from '../activities/http/controller.mjs';
import { handleNutrition } from '../nutrition/http/controller.mjs';
import { handleBloom } from '../bloom/http/controller.mjs';
import { handleHabits } from '../habits/http/controller.mjs';
import { handleDashboard } from '../dashboard/controller.mjs';
import { handleHealth } from '../health/controller.mjs';
import { handleAlerts } from '../alerts/controller.mjs';
const modules = [
	[handleImport, ['/api/v2/bloom/import', '/api/v2/nutrition/import']],
	[handleBloomTools, ['/api/v2/bloom/places', '/api/v2/bloom/purge']],
	[handleSimulation, ['/api/v2/health/simulation']],
	[handleHistory, ['/api/v2/finance/history']],
	[handleTdee, ['/api/v2/health/tdee']],
	[handleLegacyExtras, ['/api/v2/finance/legacy-extras']],
	[handleAdmin, ['/api/v2/admin/status', '/api/v2/admin/export']],
	[handleLinkPreview, ['/api/v2/bloom/link-preview']],
	[handleDesk, ['/api/v2/finance/desk']],
	[handleForecast, ['/api/v2/finance/forecast']],
	[
		handleFinance,
		[
			'/api/v2/finance/catalog',
			'/api/v2/finance/suggest',
			'/api/v2/finance/catalog/legacy',
			'/api/v2/finance/movements',
			'/api/v2/finance/movements/create',
			'/api/v2/finance/movements/edit',
			'/api/v2/finance/movements/classify',
			'/api/v2/finance/movements/destination',
			'/api/v2/finance/period',
			'/api/v2/finance/budget',
			'/api/v2/finance/plans',
			'/api/v2/finance/plans/quote',
			'/api/v2/finance/overview',
			'/api/v2/finance/expense-routing',
		],
	],
	[handleGoals, ['/api/v2/nutrition/goals']],
	[handleStacks, ['/api/v2/nutrition/stacks', '/api/v2/nutrition/stacks/record']],
	[handleActivities, ['/api/v2/activities']],
	[handlePersonalEvents, ['/api/v2/personal-events']],
	[handleNutrition, ['/api/v2/nutrition/day', '/api/v2/nutrition/foods', '/api/v2/nutrition/period']],
	[handleBloom, ['/api/v2/bloom', '/api/v2/bloom/item', '/api/v2/bloom/collection']],
	[handleHabits, ['/api/v2/habits']],
	[handleDashboard, ['/api/v2/dashboard']],
	[handleHealth, ['/api/v2/health']],
	[handleAlerts, ['/api/v2/alerts', '/api/v2/alerts/preview']],
	[handleAlertSettings, ['/api/v2/alerts/settings']],
	[handleCustomDrafts, ['/api/v2/alerts/drafts', '/api/v2/alerts/evaluate']],
	[handleAppLayout, ['/api/v2/settings/app-layout']],
	[handleWebLayout, ['/api/v2/settings/web-layout']],
	[handleBudgetSettings, ['/api/v2/finance/budget-settings']],
	[handleCategoryUsage, ['/api/v2/finance/catalog/usage']],
	[handlePlanningSettings, ['/api/v2/finance/forecast-settings', '/api/v2/finance/planning-settings']],
];
const routes = new Map();
for (const [handler, paths] of modules)
	for (const path of paths) {
		if (routes.has(path)) throw Error('Duplicate API path');
		routes.set(path, handler);
	}
export const apiPaths = Object.freeze([...routes.keys()]);
// Production adapter must verify the authenticated principal and dataset scope before dispatch.
export async function dispatchAPI(request, context) {
	const handler = routes.get(new URL(request.url).pathname);
	if (!handler) return problem('Not found', 404);
	if (typeof context?.principal !== 'string' || !context.principal.trim()) return problem('Unauthorized', 401);
	return handler(request, context);
}
