import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
export const STAGE_ID = 'lifeos-rework-1224-synthetic';
export async function stageContext(env) {
	if (env.LIFEOS_STAGE_MODE !== 'synthetic' || env.DATASET_PRINCIPAL !== 'synthetic' || !env.DB) throw Error('Unverified stage');
	const [marker, owners] = await env.DB.batch([env.DB.prepare('SELECT id,kind FROM lifeos_stage_identity'), env.DB.prepare(scopeQuery)]);
	if (marker.results.length !== 1 || marker.results[0].id !== STAGE_ID || marker.results[0].kind !== 'synthetic')
		throw Error('Unverified stage DB');
	requireSinglePrincipal('single-principal', owners.results, env.DATASET_PRINCIPAL);
	return { DB: env.DB, principal: env.DATASET_PRINCIPAL, ledgerScope: 'single-principal' };
}
