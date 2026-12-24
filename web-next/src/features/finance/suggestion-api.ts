import { useEffect, useState } from 'react';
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
export function useCategorySuggestion(description: string, enabled: boolean, revision: number) {
	const [loaded, setLoaded] = useState<{ description: string; result: Result } | null>(null);
	useEffect(() => {
		if (!enabled || description.trim().length < 2) return;
		const abort = new AbortController();
		const timer = setTimeout(async () => {
			try {
				const response = await fetch('/api/v2/finance/suggest', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					cache: 'no-store',
					signal: abort.signal,
					body: JSON.stringify({ description }),
				});
				if (!response.ok) return;
				const value: unknown = await response.json();
				if (!abort.signal.aborted && decode(value) && value.revision === revision) setLoaded({ description, result: value });
			} catch {
				/* An unavailable suggestion never selects an arbitrary category. */
			}
		}, 220);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	}, [description, enabled, revision]);
	return enabled && loaded?.description === description && loaded.result.revision === revision ? loaded.result.suggestion : null;
}
