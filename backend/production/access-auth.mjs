// Cloudflare Access Static Assets router does not forward ctx.access.
// Verify the signed application assertion using only configured issuer/audience.
const encoder = new TextEncoder(),
	decoder = new TextDecoder('utf-8', { fatal: true });
const keyCache = new Map();
const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const issuerPattern = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/i;
export function accessConfigured(env) {
	return (
		issuerPattern.test(env.ACCESS_ISSUER ?? '') &&
		/^[a-f0-9]{64}$/i.test(env.ACCESS_AUDIENCE ?? '') &&
		/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.ACCESS_EMAIL ?? '')
	);
}
function decode(part) {
	if (!/^[A-Za-z0-9_-]+$/.test(part)) throw Error('Invalid JWT');
	return Uint8Array.from(
		atob(
			part
				.replace(/-/g, '+')
				.replace(/_/g, '/')
				.padEnd(Math.ceil(part.length / 4) * 4, '='),
		),
		(c) => c.charCodeAt(0),
	);
}
async function keys(issuer) {
	const old = keyCache.get(issuer),
		now = Date.now();
	if (old && old.until > now) return old.promise;
	const promise = (async () => {
		const r = await fetch(issuer + '/cdn-cgi/access/certs', { redirect: 'manual', signal: AbortSignal.timeout(5000) });
		if (!r.ok) throw Error('Access keys unavailable');
		const j = await r.json();
		if (!Array.isArray(j.keys) || j.keys.length > 10) throw Error('Invalid Access keys');
		return j.keys;
	})();
	keyCache.set(issuer, { until: now + 60_000, promise });
	try {
		return await promise;
	} catch (e) {
		keyCache.delete(issuer);
		throw e;
	}
}
export async function verifyAccess(request, env) {
	const deny = (reason) => {
		console.warn('lifeos-access-denied', reason);
		return false;
	};
	let phase = 'parse';
	try {
		const token = request.headers.get('cf-access-jwt-assertion');
		if (!accessConfigured(env)) return deny('configuration');
		if (!token)
			return deny(
				request.headers.get('cookie')?.includes('CF_Authorization=')
					? 'assertion-missing-cookie-present'
					: 'assertion-missing-cookie-absent',
			);
		if (token.length > 16384) return deny('token-size');
		const [h, p, s, ...extra] = token.split('.');
		if (extra.length || !h || !p || !s) return deny('token-format');
		const header = JSON.parse(decoder.decode(decode(h))),
			claims = JSON.parse(decoder.decode(decode(p))),
			now = Math.floor(Date.now() / 1000);
		if (
			header.alg !== 'RS256' ||
			typeof header.kid !== 'string' ||
			header.kid.length > 128 ||
			header.crit !== undefined ||
			header.b64 !== undefined
		)
			return deny('algorithm');
		if (claims.iss !== env.ACCESS_ISSUER) return deny('issuer');
		if (!Array.isArray(claims.aud) || !claims.aud.includes(env.ACCESS_AUDIENCE)) return deny('audience');
		if (claims.type !== 'app') return deny('token-type');
		if (typeof claims.sub !== 'string' || !claims.sub) return deny('subject');
		if (typeof claims.email !== 'string' || claims.email.toLowerCase() !== env.ACCESS_EMAIL.toLowerCase()) return deny('owner');
		if (!Number.isSafeInteger(claims.exp) || claims.exp <= now) return deny('expiry');
		if (!Number.isSafeInteger(claims.nbf) || claims.nbf > now + 5) return deny('not-before');
		if (!Number.isSafeInteger(claims.iat) || claims.iat > now + 5) return deny('issued-at');
		phase = 'key-fetch';
		const matches = (await keys(env.ACCESS_ISSUER)).filter(
			(k) => k.kid === header.kid && k.kty === 'RSA' && k.alg === 'RS256' && k.use === 'sig',
		);
		if (matches.length !== 1) return deny('key-match');
		phase = 'key-import';
		const key = await crypto.subtle.importKey('jwk', matches[0], algorithm, false, ['verify']);
		phase = 'signature';
		return (
			(key.algorithm.modulusLength >= 2048 && (await crypto.subtle.verify(algorithm, key, decode(s), encoder.encode(h + '.' + p)))) ||
			deny('signature')
		);
	} catch {
		return deny(phase + '-exception');
	}
}
