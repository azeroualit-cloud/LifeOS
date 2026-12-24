import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
test('one dynamic suggestion follows canonical category rename and never suggests archived or ambiguous rules', async () => {
	const stage = await startStageWorker();
	try {
		const origin = 'https://localhost',
			headers = {
				authorization: 'Basic ' + Buffer.from('nas:' + stage.password).toString('base64'),
				origin,
				'content-type': 'application/json',
			};
		const post = (path, input) => stage.mf.dispatchFetch(origin + path, { method: 'POST', headers, body: JSON.stringify(input) });
		await stage.DB.prepare("INSERT INTO finance_category_rules_v2 VALUES('synthetic','test-rule','fuel','ESSO',1,1)").run();
		await stage.DB.prepare(
			"INSERT INTO finance_category_rules_v2 VALUES('synthetic','test-unbounded','service','E*.*S*.*S*.*O*',0,1)",
		).run();
		const native = await post('/api/getFinanceCategorySuggestion', ['ESSO station']);
		assert.equal(native.status, 200);
		const a = await native.json();
		const web = await post('/api/v2/finance/suggest', { description: 'ESSO station' });
		assert.equal(web.status, 200);
		assert.deepEqual(await web.json(), a);
		assert.equal(a.suggestion.id, 'fuel');
		assert.equal(a.suggestion.name, 'Benzina');
		await stage.DB.batch([
			stage.DB.prepare("UPDATE finance_categories_v2 SET name='Carburante',normalized_name='carburante' WHERE id='fuel'"),
			stage.DB.prepare('UPDATE finance_catalog_revision SET revision=2'),
		]);
		const b = await (await post('/api/getFinanceCategorySuggestion', ['ESSO station'])).json();
		assert.equal(b.suggestion.name, 'Carburante');
		assert.equal(b.revision, 2);
		await stage.DB.prepare("INSERT INTO finance_category_rules_v2 VALUES('synthetic','test-ambiguous','service','ESSO',1,1)").run();
		assert.equal((await (await post('/api/getFinanceCategorySuggestion', ['ESSO station'])).json()).suggestion, null);
		await stage.DB.prepare("UPDATE finance_category_rules_v2 SET enabled=0 WHERE id='test-ambiguous'").run();
		await stage.DB.prepare("UPDATE finance_categories_v2 SET archived=1 WHERE id='fuel'").run();
		assert.equal((await (await post('/api/getFinanceCategorySuggestion', ['ESSO station'])).json()).suggestion, null);
		assert.equal((await stage.DB.prepare('SELECT count(*) n FROM movements').first()).n, 1);
	} finally {
		await stage.close();
	}
});
