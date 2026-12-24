import { readVersionedSetting, compareAndSetSetting, settingEqual } from '../common/versioned-setting.mjs';
const key = 'app-layout';
const valid = (slot) => slot === 'finance' || slot === 'bloom';
const state = (db, principal, scope) => readVersionedSetting(db, principal, scope, key);
const dto = (s) => ({ key, doc: s.doc, modified: s.modified, token: s.token });
export async function readAppLayout(db, principal, scope) {
	const s = await state(db, principal, scope),
		slot = s.doc.tabSlot;
	return {
		tabSlot: valid(slot) ? slot : null,
		token: s.token,
		modified: s.modified,
		configured: valid(slot),
		unsupported: slot !== undefined && !valid(slot),
	};
}
export async function readLegacyAppLayout(db, principal, scope) {
	return dto(await state(db, principal, scope));
}
export async function writeAppLayout(db, principal, scope, input) {
	if (typeof input?.expectedToken !== 'string' || !valid(input.tabSlot)) throw Error('Invalid app layout');
	const old = await state(db, principal, scope),
		doc = { ...old.doc, tabSlot: input.tabSlot };
	if (settingEqual(old.doc, doc)) return { status: 'applied', modified: old.modified };
	if (input.expectedToken !== old.token) return { status: 'stale' };
	const modified = Math.max(Date.now(), Math.floor(old.modified) + 1);
	return (await compareAndSetSetting(db, principal, old, doc, modified)) ? { status: 'applied', modified } : { status: 'stale' };
}
export async function writeLegacyAppLayout(db, principal, scope, input, modified, expected) {
	if (!valid(input?.tabSlot) || !Number.isFinite(modified) || modified <= 0 || modified > Date.now() + 86400000)
		throw Error('Invalid app layout');
	const old = await state(db, principal, scope),
		doc = { ...old.doc, ...input };
	if (settingEqual(old.doc, doc)) return { saved: true, ...dto(old) };
	if ((old.raw !== null && expected !== old.token) || modified <= old.modified) throw Error('App layout revision required');
	if (!(await compareAndSetSetting(db, principal, old, doc, modified))) throw Error('App layout revision conflict');
	return { saved: true, ...dto(await state(db, principal, scope)) };
}
