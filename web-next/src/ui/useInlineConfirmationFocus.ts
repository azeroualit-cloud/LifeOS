import { useId, useLayoutEffect, useRef, type RefObject } from 'react';

/** Existing inline confirmation, not a modal or a new confirmation step.
 * Focus the safe action on entry; only a deliberate cancel restores opener. */
export function useInlineConfirmationFocus(open: boolean, opener: RefObject<HTMLButtonElement | null>) {
	const cancelRef = useRef<HTMLButtonElement>(null);
	const restore = useRef(false);
	const descriptionId = useId();
	useLayoutEffect(() => {
		if (open) {
			cancelRef.current?.focus();
		} else if (restore.current) {
			restore.current = false;
			opener.current?.focus();
		}
	}, [open, opener]);
	return {
		cancelRef,
		descriptionId,
		restoreOnCancel: () => {
			restore.current = true;
		},
	};
}
