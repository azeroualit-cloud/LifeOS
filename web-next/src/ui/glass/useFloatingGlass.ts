import { useEffect, type RefObject } from 'react';
import './glass.css';
type Engine = {
	version: string;
	supported: boolean;
	attach(el: HTMLElement, options: Record<string, unknown>): unknown;
	detach(el: HTMLElement): void;
};
declare global {
	interface Window {
		LiquidGlass?: Engine;
	}
}
const setting = (name: string, fallback: number) => {
	const n = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
	return Number.isFinite(n) ? n : fallback;
};
export function useFloatingGlass(ref: RefObject<HTMLElement | null>, ready: boolean) {
	useEffect(() => {
		const el = ref.current;
		// CSS fallback stays visible while the primary route loads.
		if (!el || !ready) return;
		const mobile = matchMedia('(max-width:767px)'),
			forced = matchMedia('(forced-colors:active)'),
			transparency = matchMedia('(prefers-reduced-transparency:reduce), (prefers-contrast:more)');
		let engine: Engine | undefined,
			observer: MutationObserver | undefined,
			disposed = false,
			sequence = 0,
			attached = false;
		const original = el.style.backdropFilter,
			originalWebkit = el.style.getPropertyValue('-webkit-backdrop-filter');
		const allowed = () =>
			mobile.matches && !forced.matches && !transparency.matches && el.isConnected && getComputedStyle(el).position === 'fixed';
		const cleanup = () => {
			observer?.disconnect();
			observer = undefined;
			if (attached) engine?.detach(el);
			attached = false;
			el.removeAttribute('data-lifeos-glass-role');
			if (forced.matches || transparency.matches) el.style.setProperty('--lifeos-engine-filter', 'none');
			else el.style.removeProperty('--lifeos-engine-filter');
			el.style.backdropFilter = original;
			if (originalWebkit) el.style.setProperty('-webkit-backdrop-filter', originalWebkit);
			else el.style.removeProperty('-webkit-backdrop-filter');
		};
		const update = async () => {
			const now = ++sequence;
			if (!allowed()) {
				cleanup();
				return;
			}
			if (attached) return;
			// Keep the approved vendor unmodified and load it only on a floating surface.
			try {
				const vendor = await import('./vendor/liquid-glass.js');
				const candidate = vendor.default as Engine | undefined;
				engine = candidate?.version === '1.0.2' ? candidate : window.LiquidGlass;
			} catch {
				return;
			}
			if (disposed || now !== sequence || !allowed()) return;
			if (engine?.version !== '1.0.2') return;
			window.LiquidGlass = engine;
			const sync = () => {
				const f = el.style.backdropFilter || el.style.getPropertyValue('-webkit-backdrop-filter');
				if (f && el.style.getPropertyValue('--lifeos-engine-filter') !== f) el.style.setProperty('--lifeos-engine-filter', f);
			};
			engine.attach(el, {
				preset: 'clear',
				blur: setting('--lifeos-lens-float-frost', 0.5),
				fallbackBlur: setting('--lifeos-lens-fallback', 18),
				chromatic: setting('--lifeos-lens-chromatic', 0.05),
				lightAngle: setting('--lifeos-lens-light', -135),
				fixedLight: true,
			});
			attached = true;
			el.setAttribute('data-lifeos-glass-role', 'floating');
			sync();
			observer = new MutationObserver(sync);
			observer.observe(el, { attributes: true, attributeFilter: ['style'] });
		};
		const change = () => {
			void update();
		};
		for (const mq of [mobile, forced, transparency]) mq.addEventListener('change', change);
		change();
		return () => {
			disposed = true;
			sequence++;
			for (const mq of [mobile, forced, transparency]) mq.removeEventListener('change', change);
			cleanup();
		};
	}, [ref, ready]);
}
