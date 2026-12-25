import { runServerAlerts } from '../alerts/scheduler.mjs';
import { verifyAccess } from './access-auth.mjs';
import { createServiceWorker } from '../http/service-worker.mjs';
import { productionConfigured, productionContext, productionRateLimit, productionAuthMode } from './context.mjs';
// No deployment configuration is provided for this entry point. Production
// bindings and dataset marker must be explicitly verified before activation.
const service = createServiceWorker({
	synthetic: false,
	configured: productionConfigured,
	authMode: productionAuthMode,
	verifyAccess,
	context: productionContext,
	rateLimit: productionRateLimit,
	access: (env) => env.LIFEOS_RELEASE_ACCESS,
});

export default {
	...service,
	async scheduled(_event, env) {
		// Only the web Access worker owns the cron; native and emergency recovery never write.
		if (env.LIFEOS_RELEASE_ACCESS !== 'normal' || productionAuthMode(env) !== 'cloudflare-access') return;
		let origins;
		try {
			origins = JSON.parse(env.LIFEOS_ALLOWED_ORIGINS ?? '');
		} catch {
			return;
		}
		if (!Array.isArray(origins) || origins.length !== 1) return;
		let url;
		try {
			url = new URL(origins[0]);
		} catch {
			return;
		}
		if (!productionConfigured(env, url)) return;
		const { DB, principal, ledgerScope } = await productionContext(env);
		const result = await runServerAlerts(DB, principal, ledgerScope);
		console.info('lifeos-alert-scheduler', result.status);
	},
};
