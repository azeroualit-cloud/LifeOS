import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocal } from '../local/server.mjs';
const base = '/api/v2/finance/movements?from=2026-10-01&to=2026-11-01';
test('movement search and semantic type are applied across the month before cursor pagination', async () => {
	const s = await startLocal();
	try {
		await s.DB.batch([
			s.DB.prepare(
				"WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<62) INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description) SELECT n,'Benzina',-3,'2026-10-30','Trade Republic','Eseguito','Spesa','Other expense' FROM seq",
			),
			s.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,description,merchant) VALUES(100,'Vecchia categoria',-12,'2026-10-01','Trade Republic','Eseguito','Spesa','CAFFÈ 100%','Bar'),(101,'Benzina',5,'2026-10-02','Trade Republic','Eseguito','Spesa','Caffè rimborso','Bar'),(102,'Benzina',-5,'2026-10-03','Trade Republic','Eseguito','Spesa','Caffè cena','Bar'),(103,'Stipendio',20,'2026-10-04','Trade Republic','Eseguito','Entrata','Caffè reddito','Bar'),(104,'Oggetti',-9,'2026-10-05','Trade Republic','Eseguito','Spesa','CAPS','Caffè mercato')",
			),
			s.DB.prepare(
				"INSERT INTO finance_movement_category_v2 VALUES('synthetic',100,'fuel','Vecchia categoria','manual',1),('synthetic',101,'fuel','Benzina','manual',1),('synthetic',102,'fuel','Benzina','manual',1),('synthetic',103,'salary','Stipendio','manual',1),('synthetic',104,'objects','Oggetti','manual',1)",
			),
		]);
		const read = async (filters) => {
			const r = await fetch(s.url + base + '&' + new URLSearchParams(filters));
			assert.equal(r.status, 200);
			return r.json();
		};
		const a = await read({ q: 'caffè', limit: '2' });
		assert.deepEqual(
			a.rows.map((x) => x.row),
			[104, 103],
		);
		assert.ok(a.nextCursor);
		const b = await read({ q: 'caffè', limit: '2', cursor: a.nextCursor });
		assert.deepEqual(
			b.rows.map((x) => x.row),
			[102, 101],
		);
		const c = await read({ q: 'caffè', limit: '2', cursor: b.nextCursor });
		assert.deepEqual(
			c.rows.map((x) => x.row),
			[100],
		);
		assert.equal(c.nextCursor, null);
		assert.deepEqual(
			(await read({ q: 'caffè', type: 'Spesa', categoryId: 'fuel' })).rows.map((x) => x.row),
			[102, 100],
		);
		assert.deepEqual(
			(await read({ q: 'caffè', type: 'Rimborso' })).rows.map((x) => x.row),
			[101],
		);
		assert.deepEqual(
			(await read({ q: 'caffè', type: 'Entrata' })).rows.map((x) => x.row),
			[103],
		);
		assert.deepEqual(
			(await read({ q: 'vecchia categoria' })).rows.map((x) => x.row),
			[100],
		);
		assert.deepEqual(
			(await read({ q: '100%' })).rows.map((x) => x.row),
			[100],
		);
		assert.equal((await read({ q: "' OR 1=1 --" })).rows.length, 0);
		assert.equal((await fetch(s.url + base + '&type=not-a-type')).status, 400);
		assert.equal((await fetch(s.url + base + '&q=' + encodeURIComponent('x'.repeat(257)))).status, 400);
	} finally {
		await s.close();
	}
});
