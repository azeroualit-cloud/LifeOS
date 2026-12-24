export interface SummaryGroup {
	id: string;
	name: string;
	archived: boolean;
}
export interface SummaryCategory {
	id: string;
	name: string;
	groupId: string;
	kind: string;
	archived: boolean;
}
export interface Summary {
	groups: SummaryGroup[];
	categories: SummaryCategory[];
}
export interface ReportCategory {
	id: string;
	name: string;
	groupId: string;
	archived: boolean;
	cents: number;
}
export interface ReportMonth {
	month: string;
	totalCents: number;
	resolvedCents: number;
	unresolvedCents: number;
	count: number;
	unresolvedCount: number;
	observed: boolean;
	complete: boolean;
	categories: ReportCategory[];
}
export interface Focus {
	id: string;
	name: string;
	actualCents: number;
	averageCents: number;
	deltaCents: number;
	observations: number;
}
export interface CategoryPeriodSummary {
	requestedMonths: number;
	observedMonths: number;
	rows: { id: string; name: string; totalCents: number; averageCents: number; observations: number; normal: boolean }[];
}
export interface PeriodReport {
	version: 2;
	clientScope: string;
	revision: number;
	catalog: Summary;
	complete: boolean;
	coverage: string;
	months: ReportMonth[];
	summary?: CategoryPeriodSummary;
	attention: { reference: string | null; focused: Focus[] };
}
export interface RoutingInfo {
	eligible: boolean;
	destination: 'ordinary' | 'savings' | 'recovery' | 'plan';
	planId: string | null;
	paymentId: string | null;
	competenceMonths: number;
	period: { start: string; end: string; count: number } | null;
	utilitySavingsCents: number;
	billBudgetMonths: string[];
	recovery: { month: string; amount_cents: number }[];
}
export interface Movement {
	routing: RoutingInfo;
	row: number;
	date: string;
	description: string;
	merchant: string;
	account: string;
	status: string;
	type: string;
	amountCents: number;
	storageType: string;
	allowedCategoryKinds: string[];
	categoryId: string | null;
	categoryName: string;
	historicalCategory: string;
	archived: boolean;
	provenance: string | null;
	versionToken: string;
	editable: boolean;
	pairedTransfer?: boolean;
}
export interface MovementPage {
	version: 2;
	clientScope: string;
	revision: number;
	catalog: Summary;
	rows: Movement[];
	nextCursor: string | null;
}
const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === 'string';
const int = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
const bool = (x: unknown): x is boolean => typeof x === 'boolean';
const month = (x: unknown): x is string => str(x) && /^20\d\d-(0[1-9]|1[0-2])$/.test(x);
function group(x: unknown): x is SummaryGroup {
	return obj(x) && str(x.id) && str(x.name) && bool(x.archived);
}
function category(x: unknown): x is SummaryCategory {
	return obj(x) && group(x) && str(x.groupId) && str(x.kind);
}
function summary(x: unknown): x is Summary {
	return obj(x) && Array.isArray(x.groups) && x.groups.every(group) && Array.isArray(x.categories) && x.categories.every(category);
}
function reportCategory(x: unknown): x is ReportCategory {
	return obj(x) && group(x) && str(x.groupId) && int(x.cents) && x.cents >= 0;
}
function reportMonth(x: unknown): x is ReportMonth {
	return (
		obj(x) &&
		month(x.month) &&
		int(x.totalCents) &&
		int(x.resolvedCents) &&
		int(x.unresolvedCents) &&
		x.totalCents === x.resolvedCents + x.unresolvedCents &&
		int(x.count) &&
		int(x.unresolvedCount) &&
		bool(x.observed) &&
		bool(x.complete) &&
		Array.isArray(x.categories) &&
		x.categories.every(reportCategory)
	);
}
function periodSummary(x: unknown): x is CategoryPeriodSummary {
	if (
		!obj(x) ||
		!int(x.requestedMonths) ||
		!int(x.observedMonths) ||
		x.observedMonths < 0 ||
		x.observedMonths > x.requestedMonths ||
		!Array.isArray(x.rows)
	)
		return false;
	const observed = x.observedMonths;
	return x.rows.every(
		(r) =>
			obj(r) &&
			str(r.id) &&
			str(r.name) &&
			int(r.totalCents) &&
			r.totalCents >= 0 &&
			int(r.averageCents) &&
			r.averageCents >= 0 &&
			int(r.observations) &&
			r.observations > 0 &&
			r.observations <= observed &&
			bool(r.normal),
	);
}
function focus(x: unknown): x is Focus {
	return obj(x) && str(x.id) && str(x.name) && int(x.actualCents) && int(x.averageCents) && int(x.deltaCents) && int(x.observations);
}
export function isPeriodReport(x: unknown): x is PeriodReport {
	return (
		obj(x) &&
		x.version === 2 &&
		str(x.clientScope) &&
		/^[a-f0-9]{64}$/.test(x.clientScope) &&
		int(x.revision) &&
		summary(x.catalog) &&
		bool(x.complete) &&
		str(x.coverage) &&
		Array.isArray(x.months) &&
		x.months.every(reportMonth) &&
		(x.summary === undefined || periodSummary(x.summary)) &&
		obj(x.attention) &&
		(x.attention.reference === null || month(x.attention.reference)) &&
		Array.isArray(x.attention.focused) &&
		x.attention.focused.every(focus)
	);
}
function movement(x: unknown): x is Movement {
	return (
		obj(x) &&
		int(x.row) &&
		str(x.date) &&
		str(x.description) &&
		str(x.merchant) &&
		str(x.account) &&
		str(x.status) &&
		str(x.type) &&
		int(x.amountCents) &&
		str(x.storageType) &&
		Array.isArray(x.allowedCategoryKinds) &&
		x.allowedCategoryKinds.every(str) &&
		(x.categoryId === null || str(x.categoryId)) &&
		str(x.categoryName) &&
		str(x.historicalCategory) &&
		bool(x.archived) &&
		(x.provenance === null || str(x.provenance)) &&
		str(x.versionToken) &&
		/^[a-f0-9]{64}$/.test(x.versionToken) &&
		bool(x.editable) &&
		(x.pairedTransfer === undefined || bool(x.pairedTransfer)) &&
		obj(x.routing) &&
		bool(x.routing.eligible) &&
		str(x.routing.destination)
	);
}
export function isMovementPage(x: unknown): x is MovementPage {
	return (
		obj(x) &&
		x.version === 2 &&
		str(x.clientScope) &&
		/^[a-f0-9]{64}$/.test(x.clientScope) &&
		int(x.revision) &&
		summary(x.catalog) &&
		Array.isArray(x.rows) &&
		x.rows.every(movement) &&
		(x.nextCursor === null || str(x.nextCursor))
	);
}
