const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = 160) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const number = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const normalize = (v) => (typeof v === 'string' ? v.normalize('NFC').trim().toLowerCase() : '');
const invalid = () => {
	throw Error('Invalid alert rule');
};
export const knownTypes = Object.freeze([
	'budgetBelow',
	'categoryOver',
	'dailyBudget',
	'paceAbove',
	'recurringOver',
	'nutritionBelow',
	'micronutrientBelow',
	'shiftTomorrow',
	'eventTomorrow',
	'prayerTimes',
	'custom',
	'systemHealth',
]);
const timed = new Set([
	'budgetBelow',
	'categoryOver',
	'dailyBudget',
	'nutritionBelow',
	'micronutrientBelow',
	'shiftTomorrow',
	'eventTomorrow',
	'custom',
]);
const prayers = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
export function migrateAlerts(input) {
	if (!record(input) || (input.rules !== undefined && !Array.isArray(input.rules))) throw Error('Invalid alert document');
	if (!Object.keys(input).length) return { version: 2, rules: [], weekly: { enabled: false } };
	if (Number(input.version) >= 2) return { ...input, rules: input.rules ?? [] };
	const old = input.rules ?? [],
		finance = record(input.finance) ? input.finance : {},
		prayer = record(input.prayer) ? input.prayer : {};
	const flags = (key, fallback) => (finance[key] === undefined ? fallback : finance[key] === true);
	const num = (key, fallback) => (typeof finance[key] === 'number' ? finance[key] : fallback);
	const frequency = num('frequency', 1),
		rules = old.filter((r) => r?.type !== 'weeklySummary');
	function add(r) {
		if (!rules.some((x) => x?.id === r.id)) rules.push(r);
	}
	add({
		id: 'fin-rhythm',
		name: 'Ritmo sopra la norma',
		type: 'paceAbove',
		enabled: flags('rhythmOn', true),
		delivery: 'sound',
		params: { percent: num('rhythmThreshold', 10) || 10, frequency },
	});
	add({
		id: 'fin-recurring',
		name: 'Spese ricorrenti fuori norma',
		type: 'recurringOver',
		enabled: flags('recurringOn', true),
		delivery: 'sound',
		params: { percent: num('recurringPercent', 25) || 25, euro: num('recurringEuro', 15) || 15, frequency },
	});
	const chosen = prayers.filter((key) => (prayer.prayers?.[key] === undefined ? key !== 'sunrise' : prayer.prayers[key] === true));
	add({
		id: 'prayer',
		name: 'Orari della preghiera',
		type: 'prayerTimes',
		enabled: prayer.enabled === true,
		delivery: prayer.delivery || 'sound',
		params: { before: typeof prayer.before === 'number' ? prayer.before : 10, prayers: chosen },
	});
	add({ id: 'system', name: 'Problemi del sito e dei dati', type: 'systemHealth', enabled: true, delivery: 'quiet', params: {} });
	return {
		...input,
		version: 2,
		rules,
		weekly: {
			enabled:
				input.finance === undefined || flags('weeklyOn', true) || old.some((r) => r?.type === 'weeklySummary' && r.enabled !== false),
		},
	};
}
export function resolveAlertCategory(params, catalog) {
	if (!record(params)) return null;
	if (text(params.categoryId, 120)) return catalog.categories.find((c) => c.id === params.categoryId && c.kind === 'expense') ?? null;
	if (!text(params.category, 120)) return null;
	const matches = catalog.categories.filter(
		(c) => c.kind === 'expense' && [c.name, ...c.aliases, ...c.legacyKeys].some((k) => normalize(k) === normalize(params.category)),
	);
	return matches.length === 1 ? matches[0] : null;
}
export function projectRules(rules, catalog) {
	if (!Array.isArray(rules) || rules.length > 200 || rules.some((r) => !record(r) || !text(r.id, 120)))
		throw Error('Invalid alert document');
	if (new Set(rules.map((r) => r.id)).size !== rules.length) throw Error('Invalid alert document');
	return rules.map((r) => {
		if (r.type !== 'categoryOver' || !record(r.params)) return r;
		const c = resolveAlertCategory(r.params, catalog);
		return c ? { ...r, params: { ...r.params, categoryId: c.id, category: c.name } } : r;
	});
}
export function validateAlertRule(rule, catalog) {
	if (
		!record(rule) ||
		!text(rule.id, 120) ||
		!text(rule.name) ||
		!knownTypes.includes(rule.type) ||
		typeof rule.enabled !== 'boolean' ||
		!['sound', 'silent', 'quiet'].includes(rule.delivery) ||
		!record(rule.params)
	)
		invalid();
	const p = rule.params,
		type = rule.type;
	if (timed.has(type) && !/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.time ?? '09:00')) invalid();
	if (
		rule.days !== undefined &&
		(!Array.isArray(rule.days) ||
			rule.days.length > 7 ||
			new Set(rule.days).size !== rule.days.length ||
			rule.days.some((x) => !Number.isInteger(x) || x < 1 || x > 7))
	)
		invalid();
	const nonnegative = (x, max = 1000000) => number(x, 0, max);
	const pct = (x) => number(x, 0, 1000);
	switch (type) {
		case 'categoryOver': {
			const c = resolveAlertCategory(p, catalog);
			if (!c || c.archived || !nonnegative(p.amount)) invalid();
			return { ...rule, params: { ...p, categoryId: c.id, category: c.name } };
		}
		case 'budgetBelow':
			if (!nonnegative(p.amount)) invalid();
			break;
		case 'paceAbove':
			if (!pct(p.percent) || ![0, 1, 2].includes(p.frequency ?? 1)) invalid();
			break;
		case 'recurringOver':
			if (!pct(p.percent) || !nonnegative(p.euro) || ![0, 1, 2].includes(p.frequency ?? 1)) invalid();
			break;
		case 'nutritionBelow':
			if (!['protein', 'kcal', 'fibre'].includes(p.nutrient) || !pct(p.percent)) invalid();
			break;
		case 'micronutrientBelow':
			if (!pct(p.percent) || !Number.isInteger(p.days) || !number(p.days, 1, 30)) invalid();
			break;
		case 'prayerTimes':
			if (
				!number(p.before ?? 10, 0, 180) ||
				!Array.isArray(p.prayers) ||
				p.prayers.some((x) => !prayers.includes(x)) ||
				new Set(p.prayers).size !== p.prayers.length
			)
				invalid();
			break;
		case 'custom':
			if (!text(p.title) || typeof p.body !== 'string' || p.body.length > 1000) invalid();
			break;
	}
	return rule;
}
export function mergeRule(previous, rule, catalog) {
	if (!record(rule) || !record(rule.params)) invalid();
	return validateAlertRule({ ...previous, ...rule, params: { ...previous?.params, ...rule.params } }, catalog);
}

function duplicatePairs(rules, catalog) {
	const bySignature = new Map(),
		pairs = new Set();
	for (const r of rules) {
		if (r.type !== 'categoryOver' || r.enabled === false || !record(r.params) || !number(r.params.amount, 0, 1000000)) continue;
		const category = resolveAlertCategory(r.params, catalog);
		if (!category) continue;
		const days = Array.isArray(r.days) && r.days.length ? [...new Set(r.days)].sort((a, b) => a - b) : [1, 2, 3, 4, 5, 6, 7];
		const signature = JSON.stringify([category.id, Math.round(r.params.amount * 100), r.time ?? '09:00', r.delivery ?? 'sound', days]);
		const ids = bySignature.get(signature) ?? [];
		for (const id of ids) pairs.add(JSON.stringify([id, r.id].sort()));
		ids.push(r.id);
		bySignature.set(signature, ids);
	}
	return pairs;
}
export function preventNewDuplicateThresholds(before, after, catalog) {
	const historical = duplicatePairs(before, catalog);
	if ([...duplicatePairs(after, catalog)].some((pair) => !historical.has(pair))) invalid();
}
