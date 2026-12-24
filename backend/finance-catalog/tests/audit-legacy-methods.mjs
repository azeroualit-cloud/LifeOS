import { legacyMethodNames } from '../../stage/legacy-read-write.mjs';
import { categoryMethod } from '../../activities/application/categories.mjs';
import { isLegacyPlanMethod } from '../../finance-plans/application/legacy.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const stage = readFileSync(resolve(root, 'backend/stage/legacy.mjs'), 'utf8');
const catalog = readFileSync(resolve(root, 'backend/finance-catalog/application/legacy-rpc.mjs'), 'utf8');
const direct = new Set(
	[...stage.matchAll(/method\s*===\s*'([A-Za-z0-9_]+)'/g), ...catalog.matchAll(/method\s*===\s*'([A-Za-z0-9_]+)'/g)].map((m) => m[1]),
);
export function recognizedLegacyMethod(method) {
	return (
		direct.has(method) ||
		(stage.includes('remainingLegacyMethod(method)') && legacyMethodNames.includes(method)) ||
		(stage.includes('categoryMethod(method)') && categoryMethod(method)) ||
		(stage.includes('isLegacyPlanMethod(method)') && isLegacyPlanMethod(method))
	);
}
