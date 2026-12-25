export class RejectedMutation extends Error {
	constructor(
		message: string,
		public readonly status?: number,
	) {
		super(message);
	}
}
export async function getJSON<T>(path: string, decode: (value: unknown) => value is T, signal?: AbortSignal): Promise<T> {
	const res = await fetch(path, { cache: 'no-store', ...(signal ? { signal } : {}) });
	if (!res.ok) throw Error('Risposta non disponibile');
	const value: unknown = await res.json();
	if (!decode(value)) throw Error('Risposta non valida');
	return value;
}
export async function postJSON<T>(path: string, body: unknown, decode: (value: unknown) => value is T, scope?: string): Promise<T> {
	const res = await fetch(path, {
		method: 'POST',
		headers: { 'content-type': 'application/json', ...(scope ? { 'x-lifeos-scope': scope } : {}) },
		body: JSON.stringify(body),
		cache: 'no-store',
	});
	if ([400, 401, 403, 415].includes(res.status)) throw new RejectedMutation('Richiesta rifiutata', res.status);
	if (!res.ok && res.status !== 409 && res.status !== 404) throw Error('Salvataggio non confermato');
	const data: unknown = await res.json();
	if (!decode(data)) throw Error('Risposta non valida');
	return data;
}
