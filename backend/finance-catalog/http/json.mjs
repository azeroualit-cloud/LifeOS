import { clientScope } from '../../common/hash.mjs';
export const json = (value, status = 200) =>
	Response.json(value, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
export const problem = (error, status) => json({ error }, status);
const MAX = 16 * 1024;
export async function boundedJSON(request) {
	const reader = request.body?.getReader();
	if (!reader) throw Error('Missing body');
	const decoder = new TextDecoder('utf-8', { fatal: true });
	let text = '',
		size = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > MAX) {
				await reader.cancel();
				throw Error('Too large');
			}
			text += decoder.decode(value, { stream: true });
		}
		text += decoder.decode();
		return JSON.parse(text);
	} finally {
		reader.releaseLock();
	}
}
export async function writeGuard(request, url, principal) {
	const scope = request.headers.get('x-lifeos-scope');
	if ((request.headers.has('origin') || scope !== null) && scope !== (await clientScope(principal)))
		return problem('Session scope changed', 403);
	if (request.headers.has('origin') && request.headers.get('origin') !== url.origin) return problem('Origin not allowed', 403);
	if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return problem('JSON required', 415);
	return null;
}
