import { accessConfigured } from './access-auth.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { sha256 } from '../common/hash.mjs';
export function productionAuthMode(env) {
	return env.LIFEOS_AUTH_MODE ?? 'password';
}
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export function productionConfigured(env, url) {
	if (
		env.LIFEOS_RELEASE_MODE !== 'production' ||
		!uuid.test(env.LIFEOS_DATASET_ID ?? '') ||
		env.DATASET_PRINCIPAL !== 'nas:' + env.LIFEOS_DATASET_ID ||
		!['normal', 'read-only'].includes(env.LIFEOS_RELEASE_ACCESS) ||
		!env.DB ||
		typeof env.AUTH_LIMITER?.limit !== 'function'
	)
		return false;
	const authMode = productionAuthMode(env);
	if (!['password', 'cloudflare-access'].includes(authMode)) return false;
	if (authMode === 'cloudflare-access' && !accessConfigured(env)) return false;
	try {
		const origins = JSON.parse(env.LIFEOS_ALLOWED_ORIGINS ?? '');
		return (
			Array.isArray(origins) &&
			origins.length >= 1 &&
			origins.length <= (authMode === 'cloudflare-access' ? 1 : 2) &&
			new Set(origins).size === origins.length &&
			origins.every((o) => typeof o === 'string' && new URL(o).protocol === 'https:' && new URL(o).origin === o) &&
			origins.includes(url.origin)
		);
	} catch {
		return false;
	}
}
export async function productionContext(env) {
	// The fixture-based stage identity must NEVER be repurposed as production.
	// The release marker is created offline after verified migration, not in a request.
	const [marker, owners, stage] = await env.DB.batch([
		env.DB.prepare('SELECT id,kind,principal FROM lifeos_release_identity'),
		env.DB.prepare(scopeQuery),
		env.DB.prepare("SELECT name FROM sqlite_schema WHERE name='lifeos_stage_identity'"),
	]);
	if (
		stage.results.length ||
		marker.results.length !== 1 ||
		marker.results[0].id !== env.LIFEOS_DATASET_ID ||
		marker.results[0].kind !== 'production' ||
		marker.results[0].principal !== env.DATASET_PRINCIPAL
	)
		throw Error('Unverified release dataset');
	requireSinglePrincipal('single-principal', owners.results, env.DATASET_PRINCIPAL);
	return { DB: env.DB, principal: env.DATASET_PRINCIPAL, ledgerScope: 'single-principal' };
}
export async function productionRateLimit(request, env) {
	// Cloudflare sets the connecting address. Missing address gets one shared
	// bucket rather than unbounded guesses. No password/user content in key.
	const key = 'lifeos-auth:' + (await sha256(request.headers.get('cf-connecting-ip') ?? 'unknown'));
	const result = await env.AUTH_LIMITER.limit({ key });
	if (typeof result?.success !== 'boolean') throw Error('Unavailable rate limiter');
	return result.success;
}
