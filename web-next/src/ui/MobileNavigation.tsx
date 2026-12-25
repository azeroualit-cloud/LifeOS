import { useRef, useState } from 'react';
import { NavigationIcon } from './NavigationIcon';
import { navigationGroupList, ungroupedNavigationRoutes, type NavigationRoute } from './navigation-model';
import { Button } from './primitives';
import { FinancePrivacyToggle } from './FinancePrivacyToggle';
import { ThemeSelect } from './ThemeSelect';
import './mobile-navigation.css';

const primary = ['dashboard', 'calendar', 'nutrition', 'overview'];
const secondaryGroups = navigationGroupList
	.map((group) => ({ ...group, ids: group.ids.filter((id) => !primary.includes(id)) }))
	.filter((group) => group.ids.length > 0);
export function MobileNavigation({ routes, active }: { routes: NavigationRoute[]; active: string }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [open, setOpen] = useState(false);
	const elsewhere = !primary.includes(active);
	const currentName = elsewhere ? routes.find((r) => r.id === active)?.label : null;
	function show() {
		if (dialog.current && !dialog.current.open) {
			dialog.current.showModal();
			setOpen(true);
		}
	}
	function close() {
		dialog.current?.close();
		setOpen(false);
	}
	function link(route: NavigationRoute, inMenu: boolean) {
		return (
			<a key={route.id} href={'#' + route.id} aria-current={route.id === active ? 'page' : undefined} onClick={inMenu ? close : undefined}>
				{!inMenu && <NavigationIcon id={route.id} />}
				<span>{route.label}</span>
			</a>
		);
	}
	const otherRoutes = ungroupedNavigationRoutes(routes);
	return (
		<>
			<div className="mobile-nav-items">
				{primary
					.map((id) => routes.find((r) => r.id === id))
					.filter((r): r is NavigationRoute => !!r)
					.map((r) => link(r, false))}
				<Button
					className="mobile-nav-more"
					data-current={elsewhere || undefined}
					aria-haspopup="dialog"
					aria-controls="mobile-nav-sections"
					aria-expanded={open}
					aria-label={currentName ? 'Altro, sezione corrente ' + currentName : 'Altro'}
					onClick={show}
				>
					<NavigationIcon id="more" />
					<span>Altro</span>
				</Button>
			</div>
			<dialog
				id="mobile-nav-sections"
				className="mobile-nav-dialog"
				ref={dialog}
				onClose={() => setOpen(false)}
				aria-labelledby="mobile-nav-heading"
			>
				<header className="mobile-nav-dialog-heading">
					<h2 id="mobile-nav-heading">Tutte le sezioni</h2>
					<Button onClick={close} aria-label="Chiudi sezioni">
						Chiudi
					</Button>
				</header>
				{secondaryGroups.map((group) => (
					<section key={group.label} className="mobile-nav-group" aria-label={group.label}>
						<h3>{group.label}</h3>
						<div>
							{group.ids
								.map((id) => routes.find((r) => r.id === id))
								.filter((r): r is NavigationRoute => !!r)
								.map((r) => link(r, true))}
						</div>
					</section>
				))}
				{otherRoutes.length > 0 && (
					<section className="mobile-nav-group" aria-label="Altre sezioni">
						<h3>Altre sezioni</h3>
						<div>{otherRoutes.map((r) => link(r, true))}</div>
					</section>
				)}
				<footer className="mobile-nav-settings">
					<FinancePrivacyToggle />
					<ThemeSelect />
				</footer>
			</dialog>
		</>
	);
}
