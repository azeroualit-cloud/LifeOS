import { useSyncExternalStore } from 'react';
import { createAccessLease } from './accessLease';
let instance: ReturnType<typeof createAccessLease> | undefined;
export const appAccessLease = () => (instance ??= createAccessLease(window.location.origin));
export function useAppAccessLease() {
	const gate = appAccessLease();
	const snapshot = useSyncExternalStore(gate.subscribe, gate.snapshot);
	return { gate, snapshot };
}
