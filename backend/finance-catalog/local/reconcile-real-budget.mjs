import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { openExistingPrivateClone } from './sqlite-clone.mjs';
import { storedCivilDay } from '../../common/civil-date.mjs';
const folder = process.argv[2],
	oldPath = process.argv[3];
const source = await readFile(oldPath, 'utf8');
if (createHash('sha256').update(source).digest('hex') !== '12d13b32111eb4c20c330277d0a41872f12e4fccf7292c3a0f6634fc7317d044')
	throw Error('Frozen reference mismatch');
const c = openExistingPrivateClone(folder);
try {
	// Reuse the frozen legacy reconciliation only for the matching private backup.
	// No private proof, bank identifier, ciphertext, or rule values are logged.
	const blob = JSON.parse(source.match(/var PRIVATE_RULES_BLOB = (\{[^\n]+\});/)[1]);
	const proof = JSON.parse(
		c.db.prepare("SELECT values_json FROM source_rows WHERE sheet='Estratto TR verificato' AND row_number=1").get().values_json,
	)[0];
	assert.equal(proof.version, 2);
	const values = [...new Set((JSON.stringify(proof).match(/IT\d{2}[A-Z]\d{22}/gi) || []).map((s) => s.toUpperCase()))];
	const keyValue = values.find((v) => createHash('sha256').update(v).digest('hex') === blob.identity);
	assert.ok(keyValue, 'Historical reconciliation identity mismatch');
	const key = await crypto.subtle.importKey(
		'raw',
		createHash('sha256')
			.update(keyValue + '|LifeOS private rules v1')
			.digest(),
		'AES-GCM',
		false,
		['decrypt'],
	);
	const config = JSON.parse(
		new TextDecoder().decode(
			await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(blob.iv, 'base64') }, key, Buffer.from(blob.ciphertext, 'base64')),
		),
	);
	const old = config.reconciliation;
	assert.ok(
		old && Number.isSafeInteger(Math.round(old.minimum * 100)) && Number.isSafeInteger(old.returnedCents) && Array.isArray(old.reviewed),
	);
	const reconciliation = {
		month: old.month,
		day: storedCivilDay(old.day),
		minimumCents: Math.round(old.minimum * 100),
		returnedCents: old.returnedCents,
		reviewed: old.reviewed,
	};
	const fixed = new Set(
		c.db
			.prepare(
				"SELECT c.name FROM finance_budget_fixed_v2 f JOIN finance_categories_v2 c ON c.id=f.category_id AND c.account_id=f.account_id WHERE NOT EXISTS (SELECT 1 FROM finance_budget_roles_v2 r WHERE r.category_id=f.category_id AND r.account_id=f.account_id AND r.role='fuel')",
			)
			.all()
			.map((r) => r.name),
	);
	const savings = new Set(['Assicurazione', 'Bollo', 'Manutenzione auto', 'Dentista', 'Straordinarie']);
	const rows = c.db
		.prepare(
			`SELECT m.source_row,m.actual_date,m.category,m.description,m.movement_type,m.amount,m.account,link.category_id,
 EXISTS(SELECT 1 FROM finance_budget_roles_v2 r WHERE r.account_id=link.account_id AND r.category_id=link.category_id AND r.role='refund') refund,
 EXISTS(SELECT 1 FROM finance_budget_roles_v2 r WHERE r.account_id=link.account_id AND r.category_id=link.category_id AND r.role='savings') saving,
 EXISTS(SELECT 1 FROM finance_budget_fixed_v2 f WHERE f.account_id=link.account_id AND f.category_id=link.category_id AND NOT EXISTS(SELECT 1 FROM finance_budget_roles_v2 r WHERE r.account_id=f.account_id AND r.category_id=f.category_id AND r.role='fuel')) fixed,
 COALESCE(p.treatment,'auto') treatment FROM movements m JOIN finance_movement_category_v2 link ON link.movement_source_row=m.source_row LEFT JOIN movement_budget_policies p ON p.movement_source_row=m.source_row WHERE m.status='Eseguito' AND m.account IN ('Revolut','Trade Republic') ORDER BY m.source_row`,
		)
		.all();
	const legacyBudget = [];
	for (const r of rows) {
		if (r.treatment !== 'auto') continue;
		const oldRefund = r.movement_type === 'Entrata' && /rimbors|refund|storno/i.test((r.category ?? '') + ' ' + (r.description ?? ''));
		const oldFree = (r.movement_type === 'Spesa' || oldRefund) && !fixed.has(r.category) && !savings.has(r.category);
		const newFree = (r.movement_type === 'Spesa' || Boolean(r.refund)) && !r.fixed && !r.saving;
		if (oldFree === newFree) continue;
		assert.ok(oldFree && !newFree, 'Unsupported historical budget intent; manual reconciliation required');
		legacyBudget.push({
			row: r.source_row,
			categoryId: r.category_id,
			historicalCategory: r.category ?? '',
			amountCents: Math.round(r.amount * 100),
			type: r.movement_type,
			account: r.account,
			date: storedCivilDay(r.actual_date),
			treatment: oldRefund ? 'refund' : 'ordinary',
		});
	}
	const decisions = JSON.parse(await readFile(join(folder, 'budget-decisions-private.json'), 'utf8'));
	decisions.privateRules = { ...decisions.privateRules, reconciliation, legacyBudget };
	await writeFile(join(folder, 'budget-decisions-private.json'), JSON.stringify(decisions, null, 2));
	console.log(JSON.stringify({ historicalBudgetTreatments: legacyBudget.length, legacyReconciliation: true }));
} finally {
	c.close();
}
