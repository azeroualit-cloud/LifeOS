export type ValueTone = 'income' | 'expense' | 'neutral' | 'positive' | 'negative' | 'attention';

/** Display semantics only. An incomplete or hidden amount never signals its sign. */
export function signedValueTone(value: number | null, complete: boolean, hidden: boolean): ValueTone {
	if (hidden || !complete || value === null || value === 0) return 'neutral';
	return value > 0 ? 'positive' : 'negative';
}
