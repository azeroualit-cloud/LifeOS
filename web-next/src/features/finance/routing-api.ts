import { useEffect, useRef, useState } from 'react';
import { useAppAccessLease } from '../../core/appAccessLease';
import { movementQuoteRoute, movementsAccess, readScoped } from '../../core/scopedTransport';
export interface RoutingPlan {
	id: string;
	name: string;
	kind: string;
	availableCents: number;
	fromFundCents: number;
	fromSavingsCents: number;
}
export interface ExpenseQuote {
	version: 1;
	categoryId: string;
	catalogRevision: number;
	planRevision: number;
	utilityCategory: boolean;
	amountCents: number;
	date: string;
	plans: RoutingPlan[];
	billSavingsDestination: boolean;
	billMonthsDestination: boolean;
}
function isQuote(v: unknown): v is ExpenseQuote {
	if (!v || typeof v !== 'object') return false;
	const r = v as Record<string, unknown>;
	return (
		r.version === 1 &&
		typeof r.categoryId === 'string' &&
		Number.isSafeInteger(r.catalogRevision) &&
		Number.isSafeInteger(r.planRevision) &&
		typeof r.utilityCategory === 'boolean' &&
		typeof r.date === 'string' &&
		Number.isSafeInteger(r.amountCents) &&
		Array.isArray(r.plans) &&
		r.plans.every((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && Number.isSafeInteger(p.availableCents))
	);
}
export function useExpenseQuote(
	enabled: boolean,
	categoryId: string,
	date: string,
	amountCents: number | null,
	period: { start: string; end: string } | null,
	scope: string,
	movementId?: number,
) {
	const p = new URLSearchParams({ categoryId, date, amountCents: String(amountCents ?? 0) });
	if (movementId) p.set('movementId', String(movementId));
	if (period) {
		p.set('competenceStartMonth', period.start);
		p.set('competenceEndMonth', period.end);
	}
	const { gate, snapshot } = useAppAccessLease();
	const key = p.toString();
	const canRead = enabled && !!categoryId && !!date && amountCents !== null && (!period || (!!period.start && !!period.end));
	const [stored, setStored] = useState<{ key: string; epoch: number; data: ExpenseQuote } | null>(null);
	const [loading, setLoading] = useState(false),
		[error, setError] = useState('');
	const [retry, setRetry] = useState(0),
		recovery = useRef(false);
	useEffect(() => {
		if (!canRead) return;
		const abort = new AbortController();
		const epoch = gate.snapshot().epoch;
		setLoading(true);
		setError('');
		setStored(null);
		const explicit = recovery.current;
		recovery.current = false;
		const expected = new URLSearchParams(key);
		const exact = (value: unknown): value is ExpenseQuote =>
			isQuote(value) &&
			value.categoryId === expected.get('categoryId') &&
			value.date === expected.get('date') &&
			value.amountCents === Number(expected.get('amountCents'));
		void readScoped(movementQuoteRoute(new URLSearchParams(key)), exact, explicit, abort.signal, { parent: movementsAccess, scope }).then(
			(result) => {
				if (abort.signal.aborted) return;
				if (result.kind === 'authorized' && gate.snapshot().epoch === epoch && gate.snapshot().scope === scope)
					setStored({ key, epoch, data: result.value });
				else if (result.kind !== 'stale') setError('Destinazione non disponibile. Riprova.');
				setLoading(false);
			},
		);
		return () => abort.abort();
	}, [canRead, key, scope, gate, retry]);
	const data =
		canRead &&
		stored?.key === key &&
		stored.epoch === snapshot.epoch &&
		snapshot.scope === scope &&
		gate.resourceStatus('finance.movements.quote') === 'authorized'
			? stored.data
			: null;
	return {
		data,
		loading: canRead && (!stored || stored.key !== key) ? !error : loading,
		error: canRead ? error : '',
		refresh: () => {
			recovery.current = true;
			setStored(null);
			setLoading(true);
			setError('');
			setRetry((n) => n + 1);
		},
	};
}
