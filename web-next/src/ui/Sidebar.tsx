import { useState } from 'react';
import './sidebar.css';
import { NavigationIcon } from './NavigationIcon';
import { navigationGroups, ungroupedNavigationRoutes, type NavigationRoute } from './navigation-model';

const children = new Set(navigationGroups.finance.ids.filter((id) => id !== 'overview'));
export function Sidebar({ routes, active, onNavigate }: { routes: NavigationRoute[]; active: string; onNavigate?: () => void }) {
	const [collapsed, setCollapsed] = useState(false);
	const childActive = children.has(active);
	const otherRoutes = ungroupedNavigationRoutes(routes);
	const open = childActive || !collapsed;
	function link({ id, label }: NavigationRoute) {
		return (
			<a key={id} href={'#' + id} aria-current={active === id ? 'page' : undefined} onClick={onNavigate}>
				<NavigationIcon id={id} />
				{label}
			</a>
		);
	}
	function group(ids: string[]) {
		return ids
			.map((id) => routes.find((route) => route.id === id))
			.filter((r): r is NavigationRoute => !!r)
			.map(link);
	}
	return (
		<div className="sidebar-links">
			<div className="sidebar-group" role="group" aria-label={navigationGroups.organization.label}>
				{group(navigationGroups.organization.ids)}
			</div>
			<div className="sidebar-group" role="group" aria-label={navigationGroups.health.label}>
				{group(navigationGroups.health.ids)}
			</div>
			<div className="sidebar-group" role="group" aria-label={navigationGroups.finance.label}>
				<div className="sidebar-parent">
					{group(['overview'])}
					<button
						type="button"
						aria-controls="finance-links"
						aria-expanded={open}
						aria-label="Sezioni Finanza"
						aria-disabled={childActive}
						title={childActive ? 'La sezione corrente resta visibile' : open ? 'Riduci Finanza' : 'Espandi Finanza'}
						onKeyDown={(event) => {
							if (event.key === 'ArrowDown' && open) {
								event.preventDefault();
								document.querySelector<HTMLAnchorElement>('#finance-links a')?.focus();
							}
						}}
						onClick={() => {
							if (!childActive) setCollapsed(!collapsed);
						}}
					>
						<svg aria-hidden="true" viewBox="0 0 24 24">
							<path d={open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'} />
						</svg>
					</button>
				</div>
				<div id="finance-links" hidden={!open}>
					{routes.filter((r) => children.has(r.id)).map(link)}
				</div>
			</div>
			<div className="sidebar-group" role="group" aria-label={navigationGroups.tools.label}>
				{group(navigationGroups.tools.ids)}
			</div>
			{otherRoutes.length > 0 && (
				<div className="sidebar-group" role="group" aria-label="Altre sezioni">
					{otherRoutes.map(link)}
				</div>
			)}
		</div>
	);
}
