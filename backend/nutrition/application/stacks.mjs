import { readVersionedSetting, compareAndSetSetting, settingEqual } from '../../common/versioned-setting.mjs';
import { normalizeStackDocument, mergeStacks } from '../domain/stacks.mjs';
const key = 'supplement-stacks';
export async function snapshot(db, principal, scope) {
	const old = await readVersionedSetting(db, principal, scope, key);
	return { ...old, doc: normalizeStackDocument(old.doc) };
}
const legacyDTO = (s) => ({ key, doc: s.doc, modified: s.modified, token: s.token });
export async function readStacks(db, principal, scope) {
	const s = await snapshot(db, principal, scope);
	return { stacks: s.doc.stacks, modified: s.modified, token: s.token };
}
export async function readLegacyStacks(db, principal, scope) {
	return legacyDTO(await snapshot(db, principal, scope));
}
export async function writeStacks(db, principal, scope, input) {
	if (!input || typeof input.expectedToken !== 'string') throw Error('Invalid supplement stacks');
	const old = await snapshot(db, principal, scope);
	const doc = { ...old.doc, stacks: mergeStacks(old.doc, input.stacks) };
	if (settingEqual(old.doc, doc)) return { status: 'applied', modified: old.modified };
	if (input.expectedToken !== old.token) return { status: 'stale' };
	const modified = Math.max(Date.now(), Math.floor(old.modified) + 1);
	return (await compareAndSetSetting(db, principal, old, doc, modified)) ? { status: 'applied', modified } : { status: 'stale' };
}
export async function writeLegacyStacks(db, principal, scope, input, modified, expected) {
	if (typeof modified !== 'number' || !Number.isFinite(modified) || modified <= 0) throw Error('Invalid supplement stacks');
	if (!Array.isArray(input?.stacks)) throw Error('Invalid supplement stacks');
	const incoming = normalizeStackDocument(input),
		old = await snapshot(db, principal, scope);
	const doc = { ...old.doc, ...incoming, stacks: mergeStacks(old.doc, incoming.stacks) };
	if (settingEqual(old.doc, doc)) return { saved: true, ...legacyDTO(old) };
	// Legacy initial import is safe; updates require the exact read token, not wall-clock ordering.
	if (expected === undefined) {
		if (old.raw !== null || modified <= old.modified || modified > Date.now() + 86400000) throw Error('Stack revision required');
	} else if (expected !== old.token) throw Error('Stack revision required');
	// A versioned write is ordered by the authoritative server revision, not the phone's clock.
	const stamp = expected === undefined ? modified : Math.max(Date.now(), Math.floor(old.modified) + 1);
	if (!(await compareAndSetSetting(db, principal, old, doc, stamp))) throw Error('Stack revision conflict');
	return { saved: true, ...legacyDTO(await snapshot(db, principal, scope)) };
}
