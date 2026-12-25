import { useEffect, useState } from 'react';
import { useAppAccessLease } from '../../core/appAccessLease';
import { readScoped, movementsAccess, movementSuggestionRoute } from '../../core/scopedTransport';
interface Suggestion {
	id: string;
	name: string;
	groupId: string;
}
interface Result {
	revision: number;
	suggestion: Suggestion | null;
}
function decode(value: unknown): value is Result {
	if (!value || typeof value !== 'object') return false;
	const record = value as Record<string, unknown>,
		s = record.suggestion;
	if (!Number.isSafeInteger(record.revision)) return false;
	if (s === null) return true;
	if (!s || typeof s !== 'object') return false;
	const entry = s as Record<string, unknown>;
	return ['id', 'name', 'groupId'].every((k) => typeof entry[k] === 'string' && Boolean(entry[k]));
}
export function useCategorySuggestion(description: string, enabled: boolean, revision: number, scope: string) {
	const { gate, snapshot } = useAppAccessLease();
	const [stored, setStored] = useState<{ description: string; result: Result; epoch: number } | null>(null);
	useEffect(() => {
		if (!enabled || description.trim().length < 2) return;
		const abort = new AbortController(),
			epoch = gate.snapshot().epoch;
		const timer = setTimeout(async () => {
			const result = await readScoped(movementSuggestionRoute, decode, false, abort.signal, {
				parent: movementsAccess,
				scope,
				body: { description },
			});
			if (
				!abort.signal.aborted &&
				result.kind === 'authorized' &&
				result.value.revision === revision &&
				gate.snapshot().epoch === epoch &&
				gate.snapshot().scope === scope
			)
				setStored({ description, result: result.value, epoch });
		}, 220);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	}, [description, enabled, revision, scope, gate]);
	return enabled &&
		stored?.description === description &&
		stored.result.revision === revision &&
		stored.epoch === snapshot.epoch &&
		snapshot.scope === scope &&
		gate.resourceStatus('finance.movements.suggest') === 'authorized'
		? stored.result.suggestion
		: null;
}
