// D1 REST JSON numbers arrive as SQLite REAL even for integral values. Preserve
// the exact migration parameter semantics with explicit integer casts while
// leaving quoted question marks and comments untouched. No SQL reordering.
export function typedD1Statement({ sql, params }) {
	if (typeof sql !== 'string' || !Array.isArray(params)) throw Error('Invalid migration statement');
	let out = '',
		mode = 'normal',
		index = 0;
	for (let i = 0; i < sql.length; i++) {
		const c = sql[i],
			n = sql[i + 1];
		if (mode === 'line') {
			out += c;
			if (c === '\n') mode = 'normal';
			continue;
		}
		if (mode === 'block') {
			out += c;
			if (c === '*' && n === '/') {
				out += n;
				i++;
				mode = 'normal';
			}
			continue;
		}
		if (mode !== 'normal') {
			out += c;
			if (c === mode) {
				if (n === mode) {
					out += n;
					i++;
				} else mode = 'normal';
			}
			continue;
		}
		if (c === '-' && n === '-') {
			out += c + n;
			i++;
			mode = 'line';
			continue;
		}
		if (c === '/' && n === '*') {
			out += c + n;
			i++;
			mode = 'block';
			continue;
		}
		if (c === "'" || c === '"' || c === '`' || c === '[') {
			mode = c === '[' ? ']' : c;
			out += c;
			continue;
		}
		if (c === '?') {
			if (/[0-9]/.test(n ?? '') || index >= params.length) throw Error('Unsupported or missing migration parameter');
			const value = params[index++];
			if (
				value !== null &&
				typeof value !== 'string' &&
				(typeof value !== 'number' || !Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
			)
				throw Error('Unsupported migration parameter type');
			out += Number.isSafeInteger(value) ? 'CAST(? AS INTEGER)' : '?';
			continue;
		}
		out += c;
	}
	if (index !== params.length || !['normal', 'line'].includes(mode)) throw Error('Migration SQL binding mismatch');
	return { sql: out, params };
}
export const typedD1Batches = (batches) => batches.map((batch) => batch.map(typedD1Statement));
