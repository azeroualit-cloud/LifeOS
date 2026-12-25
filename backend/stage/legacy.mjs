import { legacyPersonalSettings } from '../personal-events/legacy-settings.mjs';
import { readRecurringCandidates } from '../alerts/recurring-candidates.mjs';
import { legacyExtraStatus } from '../finance-overview/legacy-extra-status.mjs';
import { readAdminStatus, legacyExport } from '../admin/export.mjs';
import { readCachedPreview } from '../bloom/application/link-preview.mjs';
import { readDesk } from '../finance-catalog/infrastructure/desk-read.mjs';
import { legacyDeskWrite } from '../finance-catalog/http/desk.mjs';
import { legacyCompletedDelete } from '../activities/application/bulk-delete.mjs';
import { readLegacyForecast, writeLegacyForecast } from '../finance-overview/forecast-settings.mjs';
import { writeLegacyPlanning } from '../finance-overview/planning-settings.mjs';
import { readCategoryUsage } from '../finance-catalog/infrastructure/category-usage.mjs';
import { readLegacyAppLayout, writeLegacyAppLayout } from '../preferences/app-layout.mjs';
import { readLegacyAlerts, writeLegacyAlerts } from '../alerts/settings.mjs';
import { readLegacyStacks, writeLegacyStacks } from '../nutrition/application/stacks.mjs';
import { legacySaveTask } from '../activities/application/legacy-task-save.mjs';
import { resumeLegacyPayment } from '../finance-plans/application/resume.mjs';
import { legacyEditMovement } from '../finance-ledger/application/legacy-edit.mjs';
import { legacyDeleteMovement } from '../finance-ledger/application/legacy-delete.mjs';
import { legacyBloomImport } from '../bloom/application/legacy-import.mjs';
import { legacyCollectionSave, legacyCollectionDelete } from '../bloom/application/collection.mjs';
import { legacyBloomRead, legacyBloomItemRead } from '../bloom/application/legacy-read.mjs';
import { legacyRoutineSave, legacyRoutineDelete } from '../habits/application/config.mjs';
import { legacySeriesDelete, legacySeriesSplit } from '../activities/application/series.mjs';
import { legacyTaskOrder, legacyTaskDelete } from '../activities/application/task-commands.mjs';
import { categoryMethod, legacyActivityCategory } from '../activities/application/categories.mjs';
import { writeAlertLog, legacyAlertLog } from '../alerts/log.mjs';
import { FoodRevisionRequired, legacyFoodSave, legacyFoodDelete, legacyFoodImport } from '../nutrition/application/catalog.mjs';
import { nutritionSetting, legacyNutritionSetting, readNutritionSetting } from '../nutrition/application/goals.mjs';
import { legacySaveBloom, legacyTrashBloom, legacyDeleteBloom } from '../bloom/application/legacy.mjs';
import { legacyPersonalEvents } from '../personal-events/legacy.mjs';
import { legacyPersonalTypes } from '../personal-events/types.mjs';
import { legacyReferenceRevisions } from './reference-revisions.mjs';
import { nativeSpending, nativeMovementIdentity, nativePlanMovements } from '../finance-overview/legacy-reports.mjs';
import { financeRaw, financeMeta } from '../finance-overview/legacy-archive.mjs';
import { legacyShift } from '../activities/application/shift.mjs';
import { legacyEventStatus } from '../activities/application/event-status.mjs';
import { legacyActivityWrite } from '../activities/application/legacy-write.mjs';
import { legacyPlanWrite, legacyPlanView, isLegacyPlanMethod, legacyPlanPositional } from '../finance-plans/application/legacy.mjs';
import { legacyFinanceOverview } from '../finance-overview/legacy-read.mjs';
import { legacyHabitCheck } from '../habits/application/legacy.mjs';
import { legacyTaskStatus } from '../activities/application/task-status.mjs';
import { legacyLifeRead } from '../activities/application/legacy-read.mjs';
import { changeExistingExpense } from '../finance-routing/change.mjs';
import { readLegacyMovement } from '../finance-routing/existing.mjs';
import { quotePlanPayment } from '../finance-plans/application/quote.mjs';
import { quoteExpense } from '../finance-routing/quote.mjs';
import { saveRoutedExpense } from '../finance-routing/write.mjs';
import { expenseStatus, cancelExpense } from '../finance-routing/status.mjs';
import { romeDay } from '../common/civil-date.mjs';
import { boundedJSON, json, problem } from '../common/http.mjs';
import { handleLegacyFinanceRpc } from '../finance-catalog/application/legacy-rpc.mjs';
import { remainingLegacyMethod, runRemainingLegacy } from './legacy-read-write.mjs';
export async function handleLegacy(request, context) {
	const url = new URL(request.url);
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	if (request.headers.get('origin') !== url.origin) return problem('Origin not allowed', 403);
	if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return problem('JSON required', 415);
	let args;
	try {
		args = await boundedJSON(request, 1500000);
	} catch {
		return problem('Invalid arguments', 400);
	}
	if (!Array.isArray(args) || args.length > 5) return problem('Invalid arguments', 400);
	const method = url.pathname.slice(5);
	if (!/^\w+$/.test(method)) return problem('Not found', 404);
	try {
		const r = await handleLegacyFinanceRpc({
			db: context.DB,
			principal: context.principal,
			method,
			args,
			ledgerScope: context.ledgerScope,
		});
		if (r.handled) return json(r.data);
		if (method === 'getSettings' && ['private-log', 'event-types'].includes(args[0]))
			return json(await legacyPersonalSettings(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'getSettings' && args[0] === 'app-layout')
			return json(await readLegacyAppLayout(context.DB, context.principal, context.ledgerScope));
		if (method === 'saveSettings' && args[0] === 'app-layout')
			return json(await writeLegacyAppLayout(context.DB, context.principal, context.ledgerScope, ...args.slice(1)));
		if (method === 'getSettings' && args[0] === 'alerts')
			return json(await readLegacyAlerts(context.DB, context.principal, context.ledgerScope));
		if (method === 'saveSettings' && args[0] === 'alerts')
			return json(await writeLegacyAlerts(context.DB, context.principal, context.ledgerScope, ...args.slice(1)));
		if (method === 'getSettings' && args[0] === 'supplement-stacks')
			return json(await readLegacyStacks(context.DB, context.principal, context.ledgerScope));
		if (method === 'saveSettings' && args[0] === 'supplement-stacks')
			return json(await writeLegacyStacks(context.DB, context.principal, context.ledgerScope, ...args.slice(1)));
		if (method === 'getSettings' && nutritionSetting(args[0]))
			return json(await readNutritionSetting(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'saveSettings' && nutritionSetting(args[0]))
			return json(await legacyNutritionSetting(context.DB, context.principal, context.ledgerScope, ...args));
		if (method === 'getForecastSettings') return json(await readLegacyForecast(context.DB, context.principal, context.ledgerScope));
		if (method === 'saveForecastSettings')
			return json(await writeLegacyForecast(context.DB, context.principal, context.ledgerScope, args[0], args[1]));
		if (method === 'savePlanningSettings')
			return json(await writeLegacyPlanning(context.DB, context.principal, context.ledgerScope, args[0], args[1], args[2], args[3]));
		if (method === 'saveEstimate') return problem('Explicit budget estimate revision required', 409);
		const resultContext = [context.DB, context.principal, context.ledgerScope, args[0]];
		if (method === 'changeExpenseDestination' || method === 'changeUtilityBill')
			return json(await changeExistingExpense(...resultContext, romeDay()));
		if (categoryMethod(method))
			return json(await legacyActivityCategory(context.DB, context.principal, context.ledgerScope, method, args[0]));
		if (method === 'saveRoutine') return json(await legacyRoutineSave(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'deleteRoutine')
			return json(await legacyRoutineDelete(context.DB, context.principal, context.ledgerScope, args[0], args[1], args[2]));
		if (method === 'setRoutineCheck') return json(await legacyHabitCheck(...resultContext));
		if (method === 'paintShift') return json(await legacyShift(...resultContext));
		if (method === 'deleteEvent')
			return json(await legacySeriesDelete(context.DB, context.principal, context.ledgerScope, args[0], args[1], args[2]));
		if (method === 'splitEventSeries') return json(await legacySeriesSplit(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'setEventOccurrence') return json(await legacyEventStatus(...resultContext));
		if (method === 'saveActivity') return json(await legacyActivityWrite(...resultContext));
		if (method === 'reorderTasks') return json(await legacyTaskOrder(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'setExtraStatus') return json(await legacyExtraStatus(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'getAdminStatus') return json(await readAdminStatus(context.DB, context.principal, context.ledgerScope));
		if (method === 'getAdminExport')
			return json(await legacyExport(context.DB, context.principal, context.ledgerScope, args[0], args[1], args[2]));
		if (method === 'getLinkPreview')
			return json(await readCachedPreview(context.DB, context.principal, context.ledgerScope, args[0], args[1]));
		if (method === 'getDeskRows' || method === 'getDeskShifts')
			return json(
				await readDesk(context.DB, context.principal, context.ledgerScope, args[0], args[1], args[2] ?? 0, method === 'getDeskShifts'),
			);
		if (method === 'setDeskCategories') return json(await legacyDeskWrite(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'deleteCompletedTasks')
			return json(await legacyCompletedDelete(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'deleteTask')
			return json(await legacyTaskDelete(context.DB, context.principal, context.ledgerScope, args[0], args[1], args[2]));
		if (method === 'saveTask') return json(await legacySaveTask(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'setTaskStatus') return json(await legacyTaskStatus(...resultContext));
		if (method === 'resumeFinancePlanPayment')
			return json(await resumeLegacyPayment(context.DB, context.principal, context.ledgerScope, args[0], romeDay()));
		if (method === 'getFinancePlans')
			return json(await legacyPlanView(context.DB, context.principal, context.ledgerScope, args[0] ?? romeDay().slice(0, 7)));
		if (['renameFinancePlan', 'setFinanceFundEnd'].includes(method) && typeof args[0] === 'string')
			return json(await legacyPlanPositional(context.DB, context.principal, context.ledgerScope, method, args, romeDay()));
		if (isLegacyPlanMethod(method))
			return json(await legacyPlanWrite(context.DB, context.principal, context.ledgerScope, method, args[0], romeDay()));
		if (method === 'getFinanceAlertCandidates')
			return json(await readRecurringCandidates(context.DB, context.principal, context.ledgerScope));
		if (method === 'getFinanceCategoryUsage') return json(await readCategoryUsage(context.DB, context.principal, context.ledgerScope));
		if (method === 'getFinanceRaw') return json(await financeRaw(...resultContext));
		if (method === 'getFinanceMeta') return json(await financeMeta(context.DB, context.principal, context.ledgerScope));
		if (method === 'getReportSpending110')
			return json(await nativeSpending(context.DB, context.principal, context.ledgerScope, args[0], args[1]));
		if (method === 'getMovementIdentity110') return json(await nativeMovementIdentity(...resultContext));
		if (method === 'getFinancePlanMovements')
			return json(
				await nativePlanMovements(context.DB, context.principal, context.ledgerScope, args[0] ?? romeDay().slice(0, 7), romeDay()),
			);
		if (method === 'getRevisions110')
			return json(await legacyReferenceRevisions(context.DB, context.principal, context.ledgerScope, url.origin));
		if (method === 'getFinanceData')
			return json(await legacyFinanceOverview(context.DB, context.principal, context.ledgerScope, args[0], args[1], romeDay(), true));
		if (method === 'getFinanceOverview')
			return json(await legacyFinanceOverview(context.DB, context.principal, context.ledgerScope, args[0], args[1]));
		if (method === 'getLifeData') return json(await legacyLifeRead(...resultContext));
		if (method === 'editMovement') return json(await legacyEditMovement(...resultContext, romeDay()));
		if (method === 'deleteMovement')
			return json(await legacyDeleteMovement(context.DB, context.principal, context.ledgerScope, args[0], args[1], romeDay()));
		if (method === 'getMovement')
			return json(await readLegacyMovement(context.DB, context.principal, context.ledgerScope, Number(args[0])));
		if (method === 'getFinancePlanPaymentQuote') {
			if (args.length !== 1) return problem('Invalid arguments', 400);
			return json(await quotePlanPayment(...resultContext, romeDay()));
		}
		if (method === 'getExpenseRouting') return json(await quoteExpense(...resultContext, romeDay()));
		if (method === 'getExpenseRequestStatus') return json(await expenseStatus(...resultContext));
		if (method === 'cancelExpenseRequest') return json(await cancelExpense(...resultContext));
		if (method === 'saveTransaction' || method === 'saveUtilityBill') return json(await saveRoutedExpense(...resultContext, romeDay()));
		if (method === 'applyEventOps') return json(await legacyPersonalEvents(...resultContext, args[1]));
		if (method === 'applyTypeOps') return json(await legacyPersonalTypes(...resultContext, args[1]));
		if (method === 'addAlertLog') return json(await writeAlertLog(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'listAlertLog') return json(await legacyAlertLog(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'saveFood') return json(await legacyFoodSave(context.DB, context.principal, context.ledgerScope, args[0], args[1]));
		if (method === 'deleteFood') return json(await legacyFoodDelete(context.DB, context.principal, context.ledgerScope, args[0], args[1]));
		if (method === 'importFoods') return json(await legacyFoodImport(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'saveBloomCollection')
			return json(await legacyCollectionSave(context.DB, context.principal, context.ledgerScope, args[0], args[1]));
		if (method === 'deleteBloomCollection')
			return json(await legacyCollectionDelete(context.DB, context.principal, context.ledgerScope, args[0], args[1], args[2]));
		if (method === 'importBloom') return json(await legacyBloomImport(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'getBloom') return json(await legacyBloomRead(context.DB, context.principal, context.ledgerScope));
		if (method === 'getBloomItem') return json(await legacyBloomItemRead(context.DB, context.principal, context.ledgerScope, args[0]));
		if (method === 'saveBloomItem') return json(await legacySaveBloom(...resultContext));
		if (method === 'trashBloomItem')
			return json(await legacyTrashBloom(context.DB, context.principal, context.ledgerScope, args[0], args[1] !== false, args[2]));
		if (method === 'deleteBloomItem') return json(await legacyDeleteBloom(...resultContext, args[1]));
		if (remainingLegacyMethod(method)) return json(await runRemainingLegacy(context, method, args));
		return problem('Legacy method not yet ported', 501);
	} catch (e) {
		// IPA112 sends this header and drops catalog changes on permanent HTTP
		// rejection. Missing legacy preconditions need an upgraded client; return
		// unavailable (not success) so the outgoing draft stays on the device.
		if (e instanceof FoodRevisionRequired && request.headers.get('x-lifeos-plans-version') === '2' && args[1] === undefined)
			return problem('Client revision support required; update pending', 503);
		if (/^Finance overview incomplete/.test(e.message)) return problem('Finance overview unavailable', 503);
		return /^Unsupported ordinary utility/.test(e.message)
			? problem('Legacy utility method not yet ported', 501)
			: problem('Legacy request rejected', 409);
	}
}
