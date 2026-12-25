import { useLayoutEffect, type RefObject } from 'react';

// Reserve the shared floating navigation actual occlusion in the document scrollport, not a guessed footer height or per-control override.
// App owns a single observer across routes and responsive breakpoints.
export function useFloatingNavInsets(navRef: RefObject<HTMLElement | null>) {
	useLayoutEffect(() => {
		const root = document.documentElement;
		const nav = navRef.current;
		if (!nav) return;
		const previous = root.style.getPropertyValue('scroll-padding-bottom');
		const priority = root.style.getPropertyPriority('scroll-padding-bottom');
		const restore = () => {
			if (previous) root.style.setProperty('scroll-padding-bottom', previous, priority);
			else root.style.removeProperty('scroll-padding-bottom');
		};
		const measure = () => {
			if (getComputedStyle(nav).position !== 'fixed') {
				restore();
				return;
			}
			const inset = Math.max(0, innerHeight - nav.getBoundingClientRect().top);
			// Existing spacing token leaves room for the visible focus outline.
			root.style.setProperty('scroll-padding-bottom', `calc(${Math.ceil(inset)}px + var(--s2))`);
		};
		const observer = new ResizeObserver(measure);
		observer.observe(nav);
		window.addEventListener('resize', measure);
		window.visualViewport?.addEventListener('resize', measure);
		measure();
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', measure);
			window.visualViewport?.removeEventListener('resize', measure);
			restore();
		};
	}, [navRef]);
}
