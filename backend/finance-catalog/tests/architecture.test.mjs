import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, relative, isAbsolute } from 'node:path';
const root = fileURLToPath(new URL('../../../', import.meta.url));
function files(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory()
			? ['tests', 'node_modules', 'local'].includes(e.name)
				? []
				: files(resolve(dir, e.name))
			: /\.(mjs|ts|tsx|css)$/.test(e.name)
				? [resolve(dir, e.name)]
				: [],
	);
}
function inside(base, path) {
	const rel = relative(base, path);
	return !rel.startsWith('..') && !isAbsolute(rel);
}
const imports = (s) => [...s.matchAll(/(?:from\s+|import\s*(?:\(\s*)?)["'](\.[^"']+)["']/g)].map((m) => m[1]);
test('new React source depends only on its source tree, no monolith, no raw HTML rendering, source max 500 lines', () => {
	const base = resolve(root, 'web-next/src');
	for (const file of files(base)) {
		const s = readFileSync(file, 'utf8');
		assert.ok(s.split(/\r?\n/).length <= 500, relative(root, file));
		assert.ok(!s.includes('dangerouslySetInnerHTML'), relative(root, file));
		for (const target of imports(s)) assert.ok(inside(base, resolve(dirname(file), target)), `${relative(root, file)} -> ${target}`);
	}
});
test('new backend modules never import frontend/native source', () => {
	const base = resolve(root, 'backend');
	for (const d of [
		'admin',
		'imports',
		'finance-catalog',
		'finance-ledger',
		'finance-budget',
		'finance-plans',
		'finance-overview',
		'finance-routing',
		'stage',
		'production',
		'activities',
		'personal-events',
		'nutrition',
		'bloom',
		'bloom-foods',
		'habits',
		'dashboard',
		'health',
		'alerts',
		'http',
		'common',
		'preferences',
	])
		for (const file of files(resolve(base, d))) {
			const s = readFileSync(file, 'utf8');
			assert.ok(s.split(/\r?\n/).length <= 500, relative(root, file));
			for (const target of imports(s)) {
				const dependency = resolve(dirname(file), target);
				assert.ok(inside(base, dependency), `${relative(root, file)} -> ${target}`);
				assert.notEqual(dependency, resolve(base, 'bloom-foods/bloomfoods.mjs'), 'runtime cannot import the legacy compatibility facade');
			}
		}
});

test('legacy Bloom/food sources are independently bounded; facade is dispatch only', () => {
	const base = resolve(root, 'backend/bloom-foods');
	assert.ok(readFileSync(resolve(base, 'bloomfoods.mjs'), 'utf8').split(/\r?\n/).length <= 100);
	for (const file of files(resolve(base, 'legacy')))
		assert.ok(readFileSync(file, 'utf8').split(/\r?\n/).length <= 350, relative(root, file));
});
