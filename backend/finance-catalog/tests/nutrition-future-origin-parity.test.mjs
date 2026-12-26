import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocal } from '../local/server.mjs';
import { bloomFoodsAction, resetBloomFoodsForTests } from '../../bloom-foods/bloomfoods.mjs';

// A meal saved from iPhone today for tomorrow and a web meal for the same
// day must reach the same D1 rows/DTO. Rome midnight crosses UTC dates.
test('phone- and web-origin planned meals share the next-day canonical macros without HealthKit duplication', async () => {
    const app = await startLocal();
    try {
        resetBloomFoodsForTests();
        const env = { DB: app.DB };
        const rpc = (method, ...args) => bloomFoodsAction(env, method, args);
        const today = '2026-12-26', tomorrow = '2026-12-27';
        const now = new Date(today + 'T20:00:00Z'), at = tomorrow + 'T00:15:00+01:00';
        const atISO = new Date(at).toISOString();
        assert.equal(atISO.slice(0, 10), today, 'planned Rome day crosses UTC date');
        const read = async day => {
            const response = await fetch(app.url + '/api/v2/nutrition/day?day=' + day);
            assert.equal(response.status, 200);
            return response.json();
        };
        const values = d => ['calories', 'protein', 'carbohydrate', 'fat', 'fibre'].map(k => d.macros[k].amount);
        // Canonical before local journal flush: genuinely empty server day.
        const early = await read(tomorrow);
        assert.equal(early.entries.length, 0);
        const id = '00000000-0000-4000-8000-000000000893';
        const phone = {
            id, at: atISO, name: 'Synthetic rice', grams: 100, ml: null,
            kcal: 200, protein: 10, carbs: 30, fat: 4, fibre: 2,
            revision: 0, modified: now.getTime(),
            app: {
                id, date: Date.parse(atISO) / 1000 - 978307200, revision: 1, confirmed: true,
                protein: 10, carbohydrate: 30, fat: 4, fibre: 2, labelCalories: 200,
                portionGrams: 100, foodName: 'Synthetic rice', foodID: 'future-rice',
                nutrientValues: { magnesium: { amount: 25 } }
            }
        };
        assert.ok(phone.modified < Date.parse(phone.at), 'edit occurred today, meal is tomorrow');
        const receipt = await rpc('saveFoodDiaryEntry', phone);
        assert.equal(receipt.saved, true);
        assert.equal(receipt.entry.day, tomorrow);
        assert.equal(receipt.entry.modified, phone.modified);
        const acknowledged = await read(tomorrow);
        assert.deepEqual(values(acknowledged), [200, 10, 30, 4, 2]);
        assert.equal(acknowledged.entries[0].id.toLowerCase(), id);
        assert.equal(acknowledged.nutrients.find(n => n.key === 'magnesium').amount, 25);
        assert.equal((await read(today)).entries.length, 0);

        await app.DB.prepare("INSERT INTO web_foods(id,name,family,basis,kcal,protein,carbs,fat,fibre,micro,updated_at) VALUES('future-rice','Synthetic rice','grain','g',200,10,30,4,2,?,'2026-12-01T12:00:00Z')")
            .bind(JSON.stringify({ magnesium: 25 })).run();
        const catalog = await (await fetch(app.url + '/api/v2/nutrition/foods?q=Synthetic%20rice')).json();
        assert.equal(catalog.foods.length, 1);
        const command = { requestId: '00000000-0000-4000-8000-000000000894', type: 'create',
            foodId: 'future-rice', foodToken: catalog.foods[0].token, quantity: 100, day: tomorrow, time: '00:15' };
        const post = () => fetch(app.url + '/api/v2/nutrition/day', {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-lifeos-scope': catalog.clientScope },
            body: JSON.stringify(command)
        });
        assert.equal((await post()).status, 200);
        assert.equal((await post()).status, 200, 'exact retry does not create another meal');
        const legacy = await rpc('listFoodDiaryDays', tomorrow, tomorrow);
        assert.equal(legacy.entries.length, 2);
        assert.ok(legacy.entries.every(e => e.day === tomorrow && e.at === atISO));
        await app.DB.prepare('INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit,sync_id) VALUES(?,?,?,?,?,?,?,?)')
            .bind('00000000-0000-4000-8000-000000000895', 'HKQuantityTypeIdentifierDietaryEnergyConsumed', atISO, atISO, tomorrow, 200, 'kcal', 'lifeos-nutrition-' + id + '-3').run();
        const both = await read(tomorrow);
        assert.equal(both.entries.length, 2);
        assert.deepEqual(values(both), [400, 20, 60, 8, 4]);
        assert.equal(both.nutrients.find(n => n.key === 'magnesium').amount, 50);
        assert.equal(both.health.calories.mirrored, 200);
        assert.equal((await read(today)).entries.length, 0);
        const period = await (await fetch(app.url + '/api/v2/nutrition/period?from=' + today + '&to=' + tomorrow)).json();
        assert.equal(period.daysWithEntries, 1);
        assert.equal(period.days[1].day, tomorrow);
        assert.equal(period.days[1].macros.calories.amount, 400);
    } finally { await app.close(); }
});
