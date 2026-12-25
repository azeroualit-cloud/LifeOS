import { useLayoutEffect, type RefObject } from 'react';

// Reveal the actual scrollport, not the document or a guessed item width. Route
// changes retain the horizontal centering behavior; keyboard/resize repair only
// if the current target would otherwise be clipped. Manual scrolling is untouched.
function reveal(nav: HTMLElement, target: HTMLElement, centerHorizontal = false) {
	const n = nav.getBoundingClientRect(), a = target.getBoundingClientRect(), s = getComputedStyle(nav);
	const left = n.left + nav.clientLeft, top = n.top + nav.clientTop,
		right = left + nav.clientWidth, bottom = top + nav.clientHeight;
	const mx = Math.min(parseFloat(s.paddingInlineStart) || 0, Math.max(0, (nav.clientWidth - a.width) / 2));
	const my = Math.min(parseFloat(s.paddingBlockStart) || 0, Math.max(0, (nav.clientHeight - a.height) / 2));
	const horizontal = nav.scrollWidth > nav.clientWidth && (centerHorizontal || a.left < left + mx || a.right > right - mx);
	const vertical = nav.scrollHeight > nav.clientHeight && (a.top < top + my || a.bottom > bottom - my);
	if (!horizontal && !vertical) return;
	nav.scrollTo({
		left: nav.scrollLeft + (horizontal ? a.left + a.width / 2 - (left + right) / 2 : 0),
		top: nav.scrollTop + (vertical ? a.top + a.height / 2 - (top + bottom) / 2 : 0),
		behavior: 'instant',
	});
}
export function useNavigationReveal(navRef: RefObject<HTMLElement | null>, routeId: string) {
	useLayoutEffect(() => {
		const nav = navRef.current, current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
		if (nav && current) reveal(nav, current, true);
	}, [navRef, routeId]);
	useLayoutEffect(() => {
		const nav = navRef.current;
		if (!nav) return;
		let frame = 0;
		const schedule = (target: HTMLElement | null) => {
			if (frame) cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => { frame = 0; if (target && nav.contains(target)) reveal(nav, target); });
		};
		const onFocus = (event: FocusEvent) => {
			const target = event.target;
			if (target instanceof HTMLElement && target.matches(':focus-visible')) schedule(target);
		};
		const onResize = () => {
			const active = document.activeElement;
			schedule(active instanceof HTMLElement && nav.contains(active) ? active : nav.querySelector<HTMLElement>('[aria-current="page"]'));
		};
		const observer = new ResizeObserver(onResize);
		observer.observe(nav);
		nav.addEventListener('focusin', onFocus);
		return () => {
			observer.disconnect();
			nav.removeEventListener('focusin', onFocus);
			if (frame) cancelAnimationFrame(frame);
		};
	}, [navRef]);
}
