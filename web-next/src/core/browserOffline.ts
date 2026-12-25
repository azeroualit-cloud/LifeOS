import { useSyncExternalStore } from 'react';

// Only the browser's explicit offline signal blocks a fresh attempt. Online
// never establishes server reachability or permission and does not replay work.
export const browserOffline = () => navigator.onLine === false;
const subscribe = (notify: () => void) => {
	window.addEventListener('offline', notify);
	window.addEventListener('online', notify);
	return () => {
		window.removeEventListener('offline', notify);
		window.removeEventListener('online', notify);
	};
};
export function useBrowserOffline() {
	return useSyncExternalStore(subscribe, browserOffline);
}
export const offlineDraftMessage = 'Sei offline. Torna online per effettuare un nuovo salvataggio.';
