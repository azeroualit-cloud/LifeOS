import { sha256 } from '../../common/hash.mjs';
export const shiftKinds = ['morning', 'afternoon', 'night', 'holiday', 'rest', 'erase'];
export const shiftToken = (day, row) => sha256(JSON.stringify([day, row?.kind ?? null, row?.updated_at ?? null]));
export const eventColumns = ['title', 'day', 'start_time', 'end_time', 'location', 'notes', 'created_at', 'updated_at'];
export const eventToken = (row, occurrence, identity) =>
	sha256(
		JSON.stringify([
			row.id,
			...eventColumns.map((k) => (k === 'day' ? (row.series_day ?? row.day) : (row[k] ?? null))),
			row.frequency ?? null,
			row.until_day ?? null,
			occurrence?.status ?? null,
			occurrence?.updated_at ?? null,
			identity?.uid ?? null,
			identity?.metadata ?? null,
		]),
	);
