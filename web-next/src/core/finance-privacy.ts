import { useSyncExternalStore } from 'react';
import { money } from './format';
const key = 'lifeos.finance-private.v1';
export const maskedMoney = '\u2022\u2022\u2022\u2022 \u20ac';
let fallback = false;
let storageFailed = false;
const listeners = new Set<() => void>();
function snapshot() {
	if (storageFailed) return fallback;
	try {
		return localStorage.getItem(key) === '1';
	} catch {
		return fallback;
	}
}
function subscribe(listener: () => void) {
	listeners.add(listener);
	const storage = (e: StorageEvent) => {
		if (e.key === key || e.key === null) listener();
	};
	window.addEventListener('storage', storage);
	return () => {
		listeners.delete(listener);
		window.removeEventListener('storage', storage);
	};
}
export function setFinancePrivate(value: boolean) {
	fallback = value;
	try {
		localStorage.setItem(key, value ? '1' : '0');
		storageFailed = false;
	} catch {
		storageFailed = true;
	}
	listeners.forEach((notify) => notify());
}
export function useFinancePrivate() {
	return useSyncExternalStore(subscribe, snapshot);
}
const hiddenMoney = (_cents: number) => maskedMoney;
export function usePrivateMoney() {
	return useFinancePrivate() ? hiddenMoney : money;
}
