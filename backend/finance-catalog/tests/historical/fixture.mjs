import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

export const expectedSHA256 = '12d13b32111eb4c20c330277d0a41872f12e4fccf7292c3a0f6634fc7317d044';

// Only an explicitly supplied, separately authorized local historical module.
// Never discover another worktree, silently skip, or substitute an artifact.
export function readHistoricalWorker() {
	const path = process.env.LIFEOS_HISTORICAL_WEB_WORKER;
	assert.ok(path && path.trim(), 'LIFEOS_HISTORICAL_WEB_WORKER must name the explicitly authorized local historical Worker.');
	let bytes;
	try {
		bytes = readFileSync(path);
	} catch (error) {
		throw new Error('Cannot read explicitly supplied historical Worker: ' + (error.code ?? 'read failed'));
	}
	assert.equal(
		createHash('sha256').update(bytes).digest('hex'),
		expectedSHA256,
		'Historical Worker SHA-256 mismatch; refusing substitute artifact.',
	);
	return bytes;
}
