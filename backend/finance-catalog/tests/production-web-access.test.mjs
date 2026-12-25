import { test } from 'node:test';
import assert from 'node:assert/strict';
import production from '../../production/worker.mjs';
const origin = 'https://website-verify.invalid';
const id = '11111111-2222-4333-8444-555555555555';
const email = 'owner@example.invalid';
const env = {
	DB: {
		batch: async () => [
			{ results: [{ id, kind: 'production', principal: 'nas:' + id }] },
			{ results: [{ account_id: 'nas:' + id }] },
			{ results: [] },
		],
		prepare: () => ({}),
	},
	LIFEOS_RELEASE_MODE: 'production',
	LIFEOS_DATASET_ID: id,
	DATASET_PRINCIPAL: 'nas:' + id,
	LIFEOS_ALLOWED_ORIGINS: JSON.stringify([origin]),
	LIFEOS_RELEASE_ACCESS: 'normal',
	LIFEOS_AUTH_MODE: 'cloudflare-access',
	ACCESS_EMAIL: email,
	ACCESS_ISSUER: 'https://test-team.cloudflareaccess.com',
	ACCESS_AUDIENCE: 'a'.repeat(64),
	AUTH_LIMITER: { limit: async () => ({ success: true }) },
	ASSETS: { fetch: async () => new Response('web shell') },
};
const get = (ctx, bindings = env, headers = {}) => production.fetch(new Request(origin + '/', { headers }), bindings, ctx);
const identity = (email) => ({ access: { getIdentity: async () => ({ email }) } });
test('Access-only web fails closed when no signed JWT is present', async () => {
	assert.equal((await get(identity(email))).status, 403);
	assert.equal((await get(identity(email.toUpperCase()))).status, 403);
	assert.equal((await get(identity('other@example.invalid'))).status, 403);
	assert.equal((await get(undefined, env, { 'cf-access-authenticated-user-email': email })).status, 403);
	assert.equal(
		(
			await get({
				access: {
					getIdentity: async () => {
						throw Error('failure');
					},
				},
			})
		).status,
		403,
	);
	assert.equal((await get(identity(email), { ...env, ACCESS_EMAIL: undefined })).status, 503);
	assert.equal((await get(identity(email), { ...env, LIFEOS_AUTH_MODE: 'unknown' })).status, 503);
	assert.equal(
		(await get(identity(email), { ...env, LIFEOS_ALLOWED_ORIGINS: JSON.stringify([origin, 'https://other.invalid']) })).status,
		503,
	);
});
import { generateKeyPairSync, sign } from 'node:crypto';
const issuer = 'https://test-team.cloudflareaccess.com';
const audience = 'a'.repeat(64);
test('static asset router strips context: signed app token still works; forged, cross-audience, wrong owner and expired tokens fail', async () => {
	const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
	const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'key1', alg: 'RS256', use: 'sig' };
	const oldFetch = globalThis.fetch;
	globalThis.fetch = async (url, init) => {
		assert.equal(init.redirect, 'manual', 'workerd does not implement redirect:error');
		assert.equal(String(url), issuer + '/cdn-cgi/access/certs');
		return Response.json({ keys: [jwk] });
	};
	const now = Math.floor(Date.now() / 1000),
		config = { ...env, ACCESS_ISSUER: issuer, ACCESS_AUDIENCE: audience };
	function jwt(p = {}, h = {}) {
		const enc = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
		const d =
			enc({ alg: 'RS256', kid: 'key1', typ: 'JWT', ...h }) +
			'.' +
			enc({ iss: issuer, aud: [audience], type: 'app', email, sub: 'user', iat: now, nbf: now - 5, exp: now + 300, ...p });
		return d + '.' + sign('RSA-SHA256', Buffer.from(d), privateKey).toString('base64url');
	}
	const request = (token) => get(undefined, config, { 'cf-access-jwt-assertion': token });
	try {
		assert.equal((await request(jwt())).status, 200);
		for (const token of [
			jwt({ aud: ['wrong'] }),
			jwt({ email: 'other@example.invalid' }),
			jwt({ exp: now - 1 }),
			jwt({ nbf: now + 100 }),
			jwt({ iss: 'https://wrong.cloudflareaccess.com' }),
			jwt({ type: 'meta' }),
			jwt({ sub: '' }),
			jwt({}, { alg: 'none' }),
			jwt().replace(/\.[^.]+$/, '.AAAA'),
		])
			assert.equal((await request(token)).status, 403);
	} finally {
		globalThis.fetch = oldFetch;
	}
});
