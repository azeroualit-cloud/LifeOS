import { readVersionedSetting, compareAndSetSetting, settingEqual } from '../common/versioned-setting.mjs';
import { defaultWebLayout, isWebLayout, isLayoutPage } from './web-layout-spec.mjs';
const state = (db, principal, scope, page) => readVersionedSetting(db, principal, scope, 'web-layout-v1:' + page);
const accepted = (s) => ({ status: 'applied', modified: s.modified });
function layoutFor(page, s) {
	// This is a separate document, never overwrite a corrupt or unsupported future version.
	if (s.raw === null) return defaultWebLayout(page);
	if (!isWebLayout(page, s.doc)) throw Error('Unsupported web layout');
	return s.doc;
}
export async function readWebLayout(db, principal, scope, page) {
	if (!isLayoutPage(page)) throw Error('Invalid layout page');
	const s = await state(db, principal, scope, page);
	return { page, layout: layoutFor(page, s), token: s.token, modified: s.modified, configured: s.raw !== null };
}
export async function writeWebLayout(db, principal, scope, page, input) {
	if (!isLayoutPage(page) || typeof input?.expectedToken !== 'string' || !isWebLayout(page, input.layout))
		throw Error('Invalid web layout');
	const old = await state(db, principal, scope, page),
		layout = layoutFor(page, old);
	if (settingEqual(layout, input.layout)) return accepted(old);
	if (input.expectedToken !== old.token) return { status: 'stale' };
	const modified = Math.max(Date.now(), Math.floor(old.modified) + 1);
	return (await compareAndSetSetting(db, principal, old, input.layout, modified)) ? { status: 'applied', modified } : { status: 'stale' };
}
