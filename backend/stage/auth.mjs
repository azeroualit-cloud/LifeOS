const encoder = new TextEncoder();
const b64url = (bytes) =>
	btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
function decode64(s) {
	if (typeof s !== 'string' || !/^[-_A-Za-z0-9]+$/.test(s) || s.length > 1024) throw Error('Invalid base64url');
	return Uint8Array.from(
		atob(
			s
				.replace(/-/g, '+')
				.replace(/_/g, '/')
				.padEnd(Math.ceil(s.length / 4) * 4, '='),
		),
		(c) => c.charCodeAt(0),
	);
}
const hmac = (secret, usages) => crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, usages);
const ttl = 30 * 86400000;
export async function passwordMatches(user, password, secret) {
	if (user !== 'nas' || typeof password !== 'string' || password.length > 1000 || typeof secret !== 'string' || secret.length < 24)
		return false;
	const [a, b] = await Promise.all([
		crypto.subtle.digest('SHA-256', encoder.encode(password)),
		crypto.subtle.digest('SHA-256', encoder.encode(secret)),
	]);
	const x = new Uint8Array(a),
		y = new Uint8Array(b);
	let diff = 0;
	for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
	return diff === 0;
}
export async function sessionCookie(secret, now = Date.now()) {
	const body = b64url(encoder.encode(JSON.stringify({ exp: now + ttl }))),
		sig = b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await hmac(secret, ['sign']), encoder.encode(body))));
	return `liquidita_session=${body}.${sig}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Strict`;
}
export async function validSession(request, secret, now = Date.now()) {
	const match = (request.headers.get('cookie') ?? '').match(/(?:^|;\s*)liquidita_session=([^;]+)/);
	if (!match || match[1].length > 512) return false;
	try {
		const [body, sig, ...extra] = match[1].split('.');
		if (extra.length || !body || !sig) return false;
		const p = JSON.parse(new TextDecoder().decode(decode64(body)));
		if (!Number.isFinite(p.exp) || p.exp <= now || p.exp > now + ttl + 60000) return false;
		return await crypto.subtle.verify('HMAC', await hmac(secret, ['verify']), decode64(sig), encoder.encode(body));
	} catch {
		return false;
	}
}
export async function authenticate(request, secret) {
	if (typeof secret !== 'string' || secret.length < 24) return false;
	if (await validSession(request, secret)) return true;
	const header = request.headers.get('authorization') ?? '';
	if (!header.startsWith('Basic ') || header.length > 1500) return false;
	try {
		const raw = atob(header.slice(6)),
			split = raw.indexOf(':');
		if (split < 0) return false;
		return passwordMatches(raw.slice(0, split), raw.slice(split + 1), secret);
	} catch {
		return false;
	}
}
