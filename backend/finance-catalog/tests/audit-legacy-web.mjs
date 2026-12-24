import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { recognizedLegacyMethod } from './audit-legacy-methods.mjs';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const baseline = resolve(dirname(root), 'LifeOS-dot-floating-glass-1223/web/local-preview/glass-paired-release/worker-release.mjs');
const bytes = readFileSync(baseline),
	hash = createHash('sha256').update(bytes).digest('hex');
assert.equal(hash, '12d13b32111eb4c20c330277d0a41872f12e4fccf7292c3a0f6634fc7317d044');
const source = bytes.toString('utf8');
const declaration = /(?:const|let|var)\s+APP_HTML\s*=\s*/.exec(source);
assert.ok(declaration);
const start = declaration.index + declaration[0].length;
assert.equal(source[start], '"');
let end = start + 1;
for (; end < source.length; end++) {
	if (source[end] === '\\') {
		end++;
		continue;
	}
	if (source[end] === '"') break;
}
const html = JSON.parse(source.slice(start, end + 1));
const htmlHash = createHash('sha256').update(html).digest('hex');
assert.equal(htmlHash, '99e435dae122ad4e1b1408c923a83156b2b79a7779eaede14e72cd8dbce05167');
const refs = new Map();
for (const m of html.matchAll(/\b(workerRequest|osWrite|request2|osRequest|submit|ask|transport|send)\(\s*['"]([a-z][A-Za-z0-9]+)['"]/g)) {
	const [_, wrapper, method] = m;
	if (
		!/^(get|save|delete|list|import|apply|set|add|remove|reorder|split|paint|resume|change|stop|rename|cancel|retry|preview|mark|archive)[A-Z]/.test(
			method,
		)
	)
		continue;
	if (!refs.has(method)) refs.set(method, new Set());
	refs.get(method).add(wrapper);
}
const rows = [...refs]
	.sort(([a], [b]) => a.localeCompare(b))
	.map(([method, wrappers]) => ({ method, wrappers: [...wrappers], recognized: recognizedLegacyMethod(method) }));
console.log(
	JSON.stringify(
		{
			workerVersion: 'e924a1fe-c875-4e44-9a64-f8fb8939059a',
			workerHash: hash,
			htmlHash,
			methods: rows.length,
			recognized: rows.filter((r) => r.recognized).length,
			unported: rows.filter((r) => !r.recognized),
			methodInventory: rows,
			limitations: [
				'Only direct RPC literals in known wrappers; computed names, DOM routes, argument variants and feature flows need additional audit',
				'Recognized does not imply payload compatibility or safe rollback',
				'Frozen local deployed artifact from 23 December; not a new verification of live metadata',
			],
		},
		null,
		2,
	),
);
