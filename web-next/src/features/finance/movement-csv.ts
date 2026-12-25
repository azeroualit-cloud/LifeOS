const movementColumns = [
	'actual_date',
	'description',
	'amount',
	'account',
	'category',
	'movement_type',
	'status',
	'merchant',
	'notes',
] as const;
// Spreadsheet applications can execute formulas in text cells even if the CSV
// field is quoted. A leading apostrophe makes those cells literal text.
function csvText(text: string) {
	const literal = /^[\s\u0000-\u0020]*[=+\-@]/.test(text) ? "'" + text : text;
	return /[";\r\n]/.test(literal) ? '"' + literal.replaceAll('"', '""') + '"' : literal;
}
export function movementCsv(rows: unknown[]): string {
	const body = rows.map((row) => {
		if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('Invalid movement row');
		const r = row as Record<string, unknown>;
		return movementColumns
			.map((key) => {
				const value = r[key];
				if (value === null) return '';
				if (key === 'amount') {
					if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Invalid movement amount');
					return String(value).replace('.', ',');
				}
				if (typeof value !== 'string') throw Error('Invalid movement text field');
				return csvText(value);
			})
			.join(';');
	});
	return '\uFEFF' + [movementColumns.join(';'), ...body].join('\r\n');
}
