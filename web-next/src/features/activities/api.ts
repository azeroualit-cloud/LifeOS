import { postJSON } from '../../core/transport';
export interface Task {
	token: string;
	id: number;
	uid: string;
	title: string;
	notes: string;
	category: string;
	status: string;
	sectionStatus?: string;
	dueDate: string | null;
	scheduledDate: string | null;
	scheduledTime: string | null;
	location: string;
}
export interface Event {
	token: string;
	id: number;
	uid: string;
	title: string;
	notes: string;
	category: string;
	dueDate: string | null;
	day: string;
	seriesDay: string;
	seriesToken: string;
	startTime: string | null;
	endTime: string | null;
	location: string;
	frequency: string;
	untilDay: string | null;
	status: string;
}
export interface Category {
	key: string;
	label: string;
	position: number;
}
export interface ActivityView {
	month: string;
	today: string;
	clientScope: string;
	tasks: Task[];
	events: Event[];
	categories: Category[];
	categoryToken: string;
	taskOrderTokens: Record<string, string>;
	shifts: { day: string; kind: string; token: string }[];
	shiftTokens: Record<string, string>;
}
export interface CreateActivity {
	type?: 'edit_task';
	uid?: string;
	sourceId?: number;
	expectedToken?: string;
	scheduledTime?: string | null;
	requestId: string;
	title: string;
	notes: string;
	category: string;
	day: string | null;
	dueDate: string | null;
	startTime: string | null;
	endTime: string | null;
	location: string;
	frequency: string;
	untilDay: string | null;
}
export type ActivityCommand =
	| ({ requestId: string; sourceId: number; uid: string; expectedToken: string } & (
			| { type: 'event_delete' }
			| {
					type: 'event_edit' | 'event_split';
					from?: string;
					title: string;
					day: string;
					category: string;
					dueDate: string | null;
					startTime: string | null;
					endTime: string | null;
					frequency: string;
					untilDay: string | null;
					notes: string;
					location: string;
			  }
	  ))
	| { type: 'task_reorder'; requestId: string; category: string; ids: number[]; expectedToken: string }
	| {
			type: 'task_delete_completed';
			requestId: string;
			category: string;
			items: { sourceId: number; uid: string; expectedToken: string }[];
	  }
	| { type: 'task_delete'; requestId: string; sourceId: number; uid: string; expectedToken: string }
	| ({ requestId: string; expectedToken: string } & (
			| { type: 'category_create'; label: string }
			| { type: 'category_rename'; key: string; label: string }
			| { type: 'category_delete'; key: string; destination: string }
			| { type: 'category_reorder'; keys: string[] }
	  ))
	| { type: 'paint_shift'; requestId: string; day: string; kind: string; expectedToken: string }
	| { type: 'event_status'; requestId: string; sourceId: number; day: string; status: 'open' | 'done' | 'skipped'; expectedToken: string }
	| CreateActivity
	| { type: 'task_status'; requestId: string; sourceId: number; expectedToken: string; status: 'todo' | 'waiting' | 'done' };
interface Receipt {
	status: 'applied' | 'conflict' | 'stale';
	uid?: string;
}
function records(v: unknown, keys: string[]): boolean {
	return Array.isArray(v) && v.every((r) => r && typeof r === 'object' && keys.every((k) => typeof r[k] === 'string'));
}
export function isActivityView(v: unknown): v is ActivityView {
	if (!v || typeof v !== 'object') return false;
	const r = v as Record<string, unknown>;
	return (
		typeof r.month === 'string' &&
		typeof r.today === 'string' &&
		typeof r.clientScope === 'string' &&
		records(r.tasks, ['uid', 'title', 'notes', 'category', 'status', 'token']) &&
		records(r.events, ['uid', 'title', 'notes', 'day', 'seriesDay', 'seriesToken', 'frequency', 'status', 'token']) &&
		records(r.categories, ['key', 'label']) &&
		typeof r.categoryToken === 'string' &&
		!!r.taskOrderTokens &&
		typeof r.taskOrderTokens === 'object' &&
		records(r.shifts, ['day', 'kind', 'token']) &&
		!!r.shiftTokens &&
		typeof r.shiftTokens === 'object'
	);
}
const isReceipt = (v: unknown): v is Receipt =>
	!!v && typeof v === 'object' && ['applied', 'conflict', 'stale'].includes(String((v as Receipt).status));
export const createActivity = (data: ActivityCommand, scope: string) => postJSON('/api/v2/activities', data, isReceipt, scope);
