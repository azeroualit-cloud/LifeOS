import { postJSON } from '../../core/transport';
import type { Metric, MacroKey } from '../nutrition/api';
export interface Habit {
	id: number;
	title: string;
	checked: boolean;
	token: string;
}
export interface DashboardData {
	day: string;
	today: string;
	clientScope: string;
	budget: { remainingCents: number | null; complete: boolean } | null;
	nutrition: { macros: Record<MacroKey, Metric>; entries: number } | null;
	activities: {
		openTasks: number;
		events: { uid: string; title: string; startTime: string | null; endTime: string | null; status: string }[];
		shift: string | null;
	} | null;
	habits: { day: string; routines: Habit[]; total: number; done: number } | null;
}
export interface HabitCommand {
	requestId: string;
	id: number;
	day: string;
	checked: boolean;
	expectedToken: string;
}
interface Receipt {
	status: 'applied' | 'stale' | 'conflict';
	id?: number;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function isDashboard(v: unknown): v is DashboardData {
	return (
		record(v) &&
		typeof v.day === 'string' &&
		typeof v.today === 'string' &&
		typeof v.clientScope === 'string' &&
		[v.budget, v.nutrition, v.activities, v.habits].every((x) => x === null || record(x)) &&
		(v.habits === null || (record(v.habits) && Array.isArray(v.habits.routines)))
	);
}
const isReceipt = (v: unknown): v is Receipt => record(v) && ['applied', 'stale', 'conflict'].includes(String(v.status));
export const writeHabit = (c: HabitCommand, scope: string) => postJSON('/api/v2/habits', c, isReceipt, scope);
