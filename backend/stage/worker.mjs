import { createServiceWorker } from '../http/service-worker.mjs';
import { stageContext } from './context.mjs';
export default createServiceWorker({
	synthetic: true,
	configured: (env) => env.LIFEOS_STAGE_MODE === 'synthetic',
	context: stageContext,
	access: (env) => env.LIFEOS_STAGE_ACCESS,
});
