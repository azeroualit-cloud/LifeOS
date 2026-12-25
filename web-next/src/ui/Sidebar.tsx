import { useState } from 'react';
import './sidebar.css';

const icons: Record<string, string> = {
	dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
	calendar: 'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4',
	activities: 'M3 6l2 2 4-5 M12 6h9 M3 16l2 2 4-5 M12 16h9',
	nutrition: 'M12 7C1 1 1 15 7 21l5-1 5 1C23 15 23 1 12 7 M12 7q0-5 5-5',
	stats: 'M2 12h5l3-8 4 16 3-8h5',
	overview: 'M21 7H4a2 2 0 0 1 0-4h13v4 M2 5v14q0 2 2 2h17V7 M21 12h-6v4h6',
	bloom: 'M12 21C2 15 3 12 3 7l6 3 3-7 3 7 6-3c0 5 1 8-9 14Z',
	alerts: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 21h4',
	guide: 'M12 21C1 21-1 3 12 3s11 18 0 18 M9 9a3 3 0 1 1 4 3l-1 2 M12 17v.1',
};
type Link = { id: string; label: string };
const children = new Set(['movements', 'budget', 'plans', 'analysis', 'catalog']);
export function Sidebar({ routes, active }: { routes: Link[]; active: string }) {
	const [collapsed, setCollapsed] = useState(false);
	const childActive = children.has(active);
	const open = childActive || !collapsed;
	function link({ id, label }: Link) {
		return (
			<a key={id} href={'#' + id} aria-current={active === id ? 'page' : undefined}>
				{icons[id] && (
					<svg aria-hidden="true" viewBox="0 0 24 24">
						<path d={icons[id]} />
					</svg>
				)}
				{label}
			</a>
		);
	}
	function group(ids: string[]) {
		return ids
			.map((id) => routes.find((route) => route.id === id))
			.filter((r): r is Link => !!r)
			.map(link);
	}
	return (
		<div className="sidebar-links">
			<div className="sidebar-group" role="group" aria-label="Organizzazione">
				{group(['dashboard', 'calendar', 'activities', 'bloom'])}
			</div>
			<div className="sidebar-group" role="group" aria-label="Benessere">
				{group(['nutrition', 'stats'])}
			</div>
			<div className="sidebar-group" role="group" aria-label="Finanze">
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
			<div className="sidebar-group" role="group" aria-label="Strumenti">
				{group(['alerts', 'guide'])}
			</div>
		</div>
	);
}
