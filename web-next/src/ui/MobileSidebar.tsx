import { useEffect, useRef, useState } from 'react';
import { Sidebar } from './Sidebar';
import type { NavigationRoute } from './navigation-model';
import { FinancePrivacyToggle } from './FinancePrivacyToggle';
import { ThemeSelect } from './ThemeSelect';
import { Button } from './primitives';
import './mobile-sidebar.css';

// Native modal provides background inertness, focus containment and Escape.
// Default mobile navigation; the previous bottom bar is retained as a comparison mode.
export function MobileSidebar({ routes, active }: { routes: NavigationRoute[]; active: string }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const opener = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const close = () => dialog.current?.close();
	useEffect(() => {
		const onRoute = () => dialog.current?.close();
		window.addEventListener('hashchange', onRoute);
		return () => window.removeEventListener('hashchange', onRoute);
	}, []);
	function show() {
		const element = dialog.current;
		if (!element || element.open) return;
		opener.current?.focus({ preventScroll: true });
		element.showModal();
		setOpen(true);
		const current = element.querySelector<HTMLElement>('[aria-current="page"]');
		const header = element.querySelector<HTMLElement>('.mobile-sidebar-heading');
		if (
			current &&
			(current.getBoundingClientRect().bottom > element.getBoundingClientRect().bottom ||
				current.getBoundingClientRect().top < (header?.getBoundingClientRect().bottom ?? element.getBoundingClientRect().top))
		)
			current.scrollIntoView({ block: 'center', behavior: 'instant' });
	}
	return (
		<>
			<Button
				ref={opener}
				className="mobile-sidebar-trigger"
				aria-label="Menu, apri navigazione"
				aria-haspopup="dialog"
				aria-controls="mobile-sidebar-drawer"
				aria-expanded={open}
				onClick={show}
			>
				<svg aria-hidden="true" viewBox="0 0 24 24">
					<path d="M4 5h16M4 12h16M4 19h16" />
				</svg>
				<span>Menu</span>
			</Button>
			<span className="mobile-sidebar-brand">LifeOS</span>
			<dialog
				id="mobile-sidebar-drawer"
				ref={dialog}
				className="mobile-sidebar-dialog"
				aria-labelledby="mobile-sidebar-title"
				onClose={() => setOpen(false)}
				onClick={(event) => {
					if (event.target !== event.currentTarget) return;
					const rect = event.currentTarget.getBoundingClientRect();
					if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
				}}
			>
				<header className="mobile-sidebar-heading">
					<h2 id="mobile-sidebar-title">Navigazione LifeOS</h2>
					<Button aria-label="Chiudi navigazione" onClick={close} className="mobile-sidebar-close">
						<svg aria-hidden="true" viewBox="0 0 24 24">
							<path d="M6 6l12 12M18 6L6 18" />
						</svg>
					</Button>
				</header>
				<Sidebar routes={routes} active={active} onNavigate={close} />
				<footer className="mobile-sidebar-settings">
					<FinancePrivacyToggle />
					<ThemeSelect />
				</footer>
			</dialog>
		</>
	);
}
