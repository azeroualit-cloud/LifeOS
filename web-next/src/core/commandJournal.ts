// A single durable exact-command journal is opted in only for audited endpoints.
// Local storage is origin-scoped; the API client scope hashes the verified dataset principal.
// Cross-tab serialization is needed before claiming/clearing a pending command.
export function commandJournal(scope: string, kind: string, key: string) {
	const durable = kind === 'create' && !!navigator.locks;
	const storage = durable ? localStorage : sessionStorage;
	const read = () => {
		const saved = storage.getItem(key);
		const prior = durable ? sessionStorage.getItem(key) : null;
		if (saved && prior && saved !== prior) throw Error('Conflicting command journals');
		return saved ?? prior;
	};
	return {
		read,
		save(request: object) {
			const raw = JSON.stringify({ version: 1, scope, request });
			storage.setItem(key, raw);
			if (durable) sessionStorage.removeItem(key);
			return raw;
		},
		clear(raw: string) {
			if (storage.getItem(key) === raw) storage.removeItem(key);
			if (durable && sessionStorage.getItem(key) === raw) sessionStorage.removeItem(key);
		},
		async exclusive<T>(callback: () => Promise<T>): Promise<T> {
			return durable ? await navigator.locks.request(key, callback) : await callback();
		},
	};
}
