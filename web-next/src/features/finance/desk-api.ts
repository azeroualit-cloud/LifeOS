import { writeScoped, movementCommands } from '../../core/scopedTransport';
export type DeskCommand = {
	requestId: string;
	expectedRevision: number;
	items: { row: number; categoryId: string; expectedToken: string }[];
};
type Receipt = { status: 'applied' | 'stale' | 'request_conflict'; count?: number };
const receipt = (x: unknown): x is Receipt =>
	!!x && typeof x === 'object' && ['applied', 'stale', 'request_conflict'].includes(String((x as Receipt).status));
export const classifyDesk = (input: DeskCommand, scope: string) => writeScoped(movementCommands.desk, input, receipt, scope);
