import { startStageWorker } from '../../../backend/finance-catalog/local/stage-worker.mjs';

// Real isolated synthetic Workerd adapter, same fixture schema and IDs as old
// direct local harness. Browser credentials are synthetic and test-only.
export async function startAuthenticatedStage() {
	const stage = await startStageWorker();
	try {
		return {
			...stage,
			url: (await stage.mf.ready).origin,
			authorize(page) {
				return page.setExtraHTTPHeaders({ authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64') });
			},
		};
	} catch (e) {
		await stage.close();
		throw e;
	}
}
