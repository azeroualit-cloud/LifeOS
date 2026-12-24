const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const ordered = (v) =>
	Array.isArray(v)
		? v.map(ordered)
		: record(v)
			? Object.fromEntries(
					Object.keys(v)
						.sort()
						.map((k) => [k, ordered(v[k])]),
				)
			: v;
export const stableJSON = (v) => JSON.stringify(ordered(v));
