import { isCatalog, isReceipt, type Catalog, type Mutation, type Receipt } from './catalog-types';
const endpoint = '/api/v2/finance/catalog';
export class RejectedMutation extends Error {}
export async function fetchCatalog(signal?: AbortSignal): Promise<Catalog> {
	const res = await fetch(endpoint, { cache: 'no-store', ...(signal ? { signal } : {}) });
	if (!res.ok) throw Error('Catalogo non disponibile');
	const data: unknown = await res.json();
	if (!isCatalog(data)) throw Error('Risposta non valida');
	return data;
}
export async function mutateCatalog(request: Mutation): Promise<Receipt> {
	const res = await fetch(endpoint, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(request),
		cache: 'no-store',
	});
	if ([400, 401, 403, 415].includes(res.status)) throw new RejectedMutation('Richiesta rifiutata');
	if (!res.ok && res.status !== 409 && res.status !== 404) throw Error('Salvataggio non confermato');
	const data: unknown = await res.json();
	if (!isReceipt(data)) throw Error('Risposta non valida');
	return data;
}
