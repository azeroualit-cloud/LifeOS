import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStageWorker } from '../local/stage-worker.mjs';
import { legacyBloomImport } from '../../bloom/application/legacy-import.mjs';
import { legacyFoodImport } from '../../nutrition/application/catalog.mjs';
const interleave = (db, edit) => {
	let calls = 0;
	return {
		prepare: db.prepare.bind(db),
		batch: async (steps) => {
			if (++calls === 2) await edit();
			return db.batch(steps);
		},
	};
};
test('bulk import never reports success if an existing matching record changes before new writes', async () => {
	const s = await startStageWorker();
	try {
		const bloom = { id: 'race-note', kind: 'note', title: 'Original', text: 'Note', modifiedAt: 1797900000, tagIDs: ['personal'] };
		await legacyBloomImport(s.DB, 'synthetic', 'single-principal', { items: [bloom], collections: [] });
		const bloomDB = interleave(s.DB, () => s.DB.prepare("UPDATE web_bloom_items SET title='Edited elsewhere' WHERE id='race-note'").run());
		await assert.rejects(
			legacyBloomImport(bloomDB, 'synthetic', 'single-principal', { items: [bloom, { ...bloom, id: 'new-note-race' }], collections: [] }),
		);
		assert.equal(await s.DB.prepare("SELECT id FROM web_bloom_items WHERE id='new-note-race'").first(), null);
		const food = {
			id: 'race-food',
			name: 'Original food',
			family: 'meal',
			basis: 'g',
			kcal: 100,
			protein: 10,
			carbs: 10,
			fat: 2,
			micro: {},
			aliases: [],
		};
		await legacyFoodImport(s.DB, 'synthetic', 'single-principal', [food]);
		const foodDB = interleave(s.DB, () => s.DB.prepare("UPDATE web_foods SET name='Edited food' WHERE id='race-food'").run());
		await assert.rejects(legacyFoodImport(foodDB, 'synthetic', 'single-principal', [food, { ...food, id: 'new-food-race' }]));
		assert.equal(await s.DB.prepare("SELECT id FROM web_foods WHERE id='new-food-race'").first(), null);
	} finally {
		await s.close();
	}
});
