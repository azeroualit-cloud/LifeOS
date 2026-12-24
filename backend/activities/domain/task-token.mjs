import { sha256 } from '../../common/hash.mjs';
export const taskColumns = [
	'title',
	'list_kind',
	'status',
	'due_date',
	'scheduled_date',
	'notes',
	'import_key',
	'created_at',
	'updated_at',
	'completed_at',
	'section_status',
	'scheduled_time',
	'sort_order',
];
export const taskToken = (row, identity) =>
	sha256(JSON.stringify([row.id, ...taskColumns.map((key) => row[key] ?? null), identity?.uid ?? null, identity?.metadata ?? null]));
