import { createServiceWorker } from '../http/service-worker.mjs';
import { productionConfigured, productionContext, productionRateLimit } from './context.mjs';
// No deployment configuration is provided for this entry point. Production
// bindings and dataset marker must be explicitly verified before activation.
export default createServiceWorker({
	synthetic: false,
	configured: productionConfigured,
	context: productionContext,
	rateLimit: productionRateLimit,
	access: (env) => env.LIFEOS_RELEASE_ACCESS,
});
