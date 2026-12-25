import { romeDay } from '../common/civil-date.mjs';
import { draftState } from './custom-drafts.mjs';
import { evaluateDraft } from './rule-draft.mjs';
import { requireSinglePrincipal, scopeQuery, civilDay } from '../common/legacy-scope.mjs';
import { previousMonth } from '../finance-catalog/domain/trends.mjs';
import { isActiveExpenseCategory } from '../finance-catalog/domain/catalog.mjs';
import {
	recordedExpenseFilter,
	expenseCents,
	resolvedExpenseCategory,
	unresolvedExpenseCategory,
} from '../finance-catalog/infrastructure/recorded-expense-sql.mjs';
import { getBudget } from '../finance-budget/application/get-budget.mjs';
import { readNutritionDay } from '../nutrition/application/read.mjs';
const number = (v) => typeof v === 'number' && Number.isFinite(v);
const rounded = (v) => Math.round(v * 100) / 100;
const unknown = (label, reason) => ({ value: null, label, reason });
const known = (value, label) => ({ value: rounded(value), label, reason: null });
const nextDay = (day) => {
	const d = new Date(day + 'T12:00:00Z');
	d.setUTCDate(d.getUTCDate() + 1);
	return d.toISOString().slice(0, 10);
};
async function expense(db, principal, scope, catalog, c, day) {
	const category = catalog.categories.find((x) => x.id === c.category && isActiveExpenseCategory(x, catalog.groups));
	if (!category) return unknown('Categoria', 'Categoria non disponibile');
	const first = day.slice(0, 7) + '-01';
	const [from, to] =
		c.period === 'day'
			? [day, nextDay(day)]
			: c.period === 'month'
				? [first, nextDay(day)]
				: [previousMonth(day.slice(0, 7)) + '-01', first];
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				`SELECT SUM(CASE WHEN c.id=? AND ${resolvedExpenseCategory} THEN ${expenseCents} END) cents, SUM(CASE WHEN c.id=? AND ${resolvedExpenseCategory} THEN 1 ELSE 0 END) observed, SUM(CASE WHEN ${unresolvedExpenseCategory} THEN 1 ELSE 0 END) unresolved
 FROM movements m LEFT JOIN finance_movement_category_v2 l ON l.account_id=? AND l.movement_source_row=m.source_row LEFT JOIN finance_categories_v2 c ON c.account_id=l.account_id AND c.id=l.category_id
 WHERE ${recordedExpenseFilter}`,
			)
			.bind(category.id, category.id, principal, from, to),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (owners.results[0].revision !== catalog.revision) throw Error('Draft catalog changed');
	const r = rows.results[0];
	if (!r?.observed || r.unresolved || !Number.isSafeInteger(r.cents))
		return unknown(category.name, r?.unresolved ? 'Movimenti non riconciliati' : 'Nessuna osservazione per questa categoria');
	return known(r.cents / 100, category.name);
}
export async function evaluateSavedDraft(db, principal, scope, input) {
	const day = civilDay(input?.day);
	if (day > romeDay()) throw Error('Invalid date');
	if (typeof input.id !== 'string' || typeof input.expectedToken !== 'string') throw Error('Invalid custom rule');
	const s = await draftState(db, principal, scope),
		rule = s.doc.rules.find((x) => x.id === input.id);
	if (!rule || input.expectedToken !== s.token) return { status: 'stale', notificationWrites: false };
	let nutrition, budget;
	const values = [];
	for (const c of rule.conditions) {
		if (c.variable === 'expense') {
			values.push(await expense(db, principal, scope, s.catalog, c, day));
			continue;
		}
		if (c.variable === 'budget') {
			budget ??= await getBudget(db, principal, day.slice(0, 7), scope, day);
			values.push(
				budget?.complete && number(budget.remainingCents)
					? known(budget.remainingCents / 100, 'Budget residuo')
					: unknown('Budget residuo', 'Budget incompleto'),
			);
			continue;
		}
		nutrition ??= await readNutritionDay(db, principal, scope, day);
		if (c.variable === 'protein') {
			const m = nutrition.macros.protein;
			values.push(
				nutrition.entries.length &&
					nutrition.entries.every((e) => e.app.nutritionNotDeclared !== true) &&
					number(m.amount) &&
					number(m.goal) &&
					m.goal > 0
					? known((m.amount * 100) / m.goal, 'Proteine (%)')
					: unknown('Proteine (%)', 'Diario o obiettivo incompleto'),
			);
		} else {
			const n = nutrition.nutrients.find((x) => x.key === c.variable);
			values.push(
				n && !n.partial && !n.estimated && number(n.amount) && number(n.goal) && n.goal > 0
					? known((n.amount * 100) / n.goal, n.name + ' (%)')
					: unknown((n?.name ?? c.variable) + ' (%)', 'Micronutriente non osservato, parziale o stimato'),
			);
		}
	}
	const after = await draftState(db, principal, scope);
	if (after.token !== s.token) return { status: 'stale', notificationWrites: false };
	const result = evaluateDraft({
		operator: rule.operator,
		conditions: rule.conditions.map((c, i) => ({ ...c, sample: values[i].value ?? '' })),
	});
	return { status: 'applied', ...result, day, observations: values, notificationWrites: false, coverage: 'recorded-observations-only' };
}
