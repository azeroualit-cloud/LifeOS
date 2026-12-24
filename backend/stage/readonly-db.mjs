const denied = () => {
	throw Error('Emergency read-only DB: statement rejected');
};
// This is a conservative defense-in-depth check on our own server queries,
// not a general SQL parser or a substitute for authorization. Values are bound
// separately. Unknown constructs fail closed during emergency.
function readStatement(sql) {
	if (typeof sql !== 'string') return false;
	// Remove SQL string literals and comments for keyword inspection. Keep quoted
	// identifiers neutral, and reject multiple statements even if valid SQL.
	const text = sql
		.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\r\n]*|\/\*[\s\S]*?\*\//g, ' ')
		.trim()
		.replace(/;\s*$/, '');
	return (
		/^(SELECT|WITH)\b/i.test(text) &&
		!text.includes(';') &&
		!/\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|PRAGMA|ATTACH|DETACH|VACUUM|REINDEX|ANALYZE|TRIGGER|BEGIN|COMMIT|ROLLBACK)\b/i.test(
			text,
		)
	);
}
export function readonlyDB(DB) {
	const originals = new WeakMap();
	function wrap(statement) {
		const proxy = Object.freeze({
			bind: (...values) => wrap(statement.bind(...values)),
			first: (...args) => statement.first(...args),
			all: () => statement.all(),
			raw: (...args) => statement.raw(...args),
			run: denied,
		});
		originals.set(proxy, statement);
		return proxy;
	}
	return Object.freeze({
		prepare(sql) {
			if (!readStatement(sql)) return denied();
			return wrap(DB.prepare(sql));
		},
		batch(statements) {
			if (!Array.isArray(statements) || statements.some((s) => !originals.has(s))) return denied();
			return DB.batch(statements.map((s) => originals.get(s)));
		},
	});
}
