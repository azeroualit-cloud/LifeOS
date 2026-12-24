const kinds = {
	calories: ['HKQuantityTypeIdentifierDietaryEnergyConsumed', 'kcal'],
	protein: ['HKQuantityTypeIdentifierDietaryProtein', 'g'],
	carbohydrate: ['HKQuantityTypeIdentifierDietaryCarbohydrates', 'g'],
	fat: ['HKQuantityTypeIdentifierDietaryFatTotal', 'g'],
	fibre: ['HKQuantityTypeIdentifierDietaryFiber', 'g'],
};
export const healthTypes = Object.values(kinds).map(([type]) => type);
// HealthKit mirrors are a separate observation, not an extra meal. Missing samples are unknown.
export function healthSummary(rows) {
	return Object.fromEntries(
		Object.entries(kinds).map(([key, [type, unit]]) => {
			const raw = rows.filter((r) => r.type === type),
				external = [],
				mirrors = new Map();
			let uncertain = false;
			for (const row of raw) {
				if (row.unit !== unit || typeof row.value !== 'number' || !Number.isFinite(row.value) || row.value < 0) {
					uncertain = true;
					continue;
				}
				if (typeof row.sync_id === 'string' && row.sync_id.startsWith('lifeos-nutrition-')) {
					const old = mirrors.get(row.sync_id);
					if (old && row.sync_version === old.sync_version && row.value !== old.value) uncertain = true;
					if (!old || row.sync_version > old.sync_version) mirrors.set(row.sync_id, row);
				} else external.push(row.value);
			}
			const mirroredValues = [...mirrors.values()].map((r) => r.value),
				sum = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) : null);
			return [
				key,
				{
					mirrored: uncertain ? null : sum(mirroredValues),
					external: uncertain ? null : sum(external),
					observedTotal: uncertain ? null : sum([...mirroredValues, ...external]),
					uncertain,
				},
			];
		}),
	);
}
