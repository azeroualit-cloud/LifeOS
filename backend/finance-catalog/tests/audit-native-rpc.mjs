import { legacyMethodNames } from '../../stage/legacy-read-write.mjs';
import { categoryMethod } from '../../activities/application/categories.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const list = (dir) =>
	readdirSync(dir, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? list(resolve(dir, x.name)) : [resolve(dir, x.name)]));
const native = list(resolve(root, 'native-next/Sources')).filter((f) => f.endsWith('.swift'));
const refs = new Map();
for (const f of native) {
	const text = readFileSync(f, 'utf8');
	// Direct RPC literals only. Computed names, wrappers and runtime conditions
	// need a separate native build and integration audit.
	for (const m of text.matchAll(
		/\b(?:read|readDetailed|perform|run|requestOnce|reportRead|cachedRead|localCopy|queueOffline)\(\s*"([A-Za-z0-9_]+)"/g,
	)) {
		if (!refs.has(m[1])) refs.set(m[1], new Set());
		refs.get(m[1]).add(relative(root, f).replaceAll('\\', '/'));
	}
}
const stage = readFileSync(resolve(root, 'backend/stage/legacy.mjs'), 'utf8'),
	plans = readFileSync(resolve(root, 'backend/finance-plans/application/legacy.mjs'), 'utf8'),
	catalog = readFileSync(resolve(root, 'backend/finance-catalog/application/legacy-rpc.mjs'), 'utf8');
const strings = (s) => [...s.matchAll(/'([A-Za-z0-9_]+)'/g)].map((m) => m[1]);
const stageMethods = new Set(
	[...stage.matchAll(/method\s*===\s*'([A-Za-z0-9_]+)'/g)]
		.map((m) => m[1])
		.concat(
			...(stage.includes('remainingLegacyMethod(method)') ? legacyMethodNames : []),
			strings(plans.match(/const methods = new Set\(\[([\s\S]*?)\]\)/)?.[1] ?? ''),
			[...catalog.matchAll(/method\s*===\s*'([A-Za-z0-9_]+)'/g)].map((m) => m[1]),
			['saveSettings'],
			...(stage.includes('categoryMethod(method)') ? [...refs.keys()].filter(categoryMethod) : []),
		),
);
const rows = [...refs]
	.sort(([a], [b]) => a.localeCompare(b))
	.map(([method, files]) => ({ method, recognized: stageMethods.has(method), files: [...files] }));
const oversized = native
	.map((f) => ({ file: relative(root, f).replaceAll('\\', '/'), lines: readFileSync(f, 'utf8').split(/\r?\n/).length - 1 }))
	.filter((f) => f.lines > 500)
	.sort((a, b) => b.lines - a.lines);
const report = {
	swiftFiles: native.length,
	oversized,
	methods: rows.length,
	recognized: rows.filter((r) => r.recognized).length,
	unported: rows.filter((r) => !r.recognized),
	recognizedMethods: rows.filter((r) => r.recognized),
	limitations: [
		'Direct static RPC literals only',
		'Recognized is not verified: payload coverage, offline retry, old clients, Swift compilation, physical device, HealthKit and Widget remain separate gates',
		'saveSettings covers guarded nutrition goals/targets, supplement stack configuration (initial import/exact token), versioned alerts, and read-only legacy category compatibility; other settings not ported',
		'direct plan attachment verified for compatible current or savings movement; recovery with existing movement still restricted',
	],
};
console.log(JSON.stringify(report, null, 2));
