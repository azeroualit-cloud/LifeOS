const key = 'life-theme'; // Same override as the previous LifeOS website.
export type ThemePreference = 'system' | 'light' | 'dark';
type ThemeState = Readonly<{ preference: ThemePreference; saveFailed: boolean }>;
const parse = (value: string | null): ThemePreference => (value === 'light' || value === 'dark' ? value : 'system');
function stored(): ThemePreference {
	try {
		return parse(localStorage.getItem(key));
	} catch {
		return 'system';
	}
}
const media = window.matchMedia('(prefers-color-scheme: light)');
const listeners = new Set<() => void>();
let state: ThemeState = { preference: stored(), saveFailed: false };
function apply() {
	document.documentElement.dataset.theme = state.preference === 'system' ? (media.matches ? 'light' : 'dark') : state.preference;
}
function update(preference: ThemePreference, saveFailed: boolean) {
	if (state.preference !== preference || state.saveFailed !== saveFailed) {
		state = { preference, saveFailed };
		apply();
		for (const listener of listeners) listener();
	}
}
// Executed before React mounts to avoid painting an incorrect saved theme.
apply();
media.addEventListener('change', () => {
	if (state.preference === 'system') apply();
});
window.addEventListener('storage', (event) => {
	if (event.key === key || event.key === null) update(stored(), false);
});

export const readTheme = () => state;
export const subscribeTheme = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};
export function setTheme(preference: ThemePreference) {
	let saveFailed = false;
	try {
		if (preference === 'system') localStorage.removeItem(key);
		else localStorage.setItem(key, preference);
	} catch {
		saveFailed = true;
	}
	update(preference, saveFailed);
}
