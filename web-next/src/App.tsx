import { lazy, Suspense, useSyncExternalStore } from 'react';
const Catalog = lazy(() => import('./features/finance/CatalogPage').then((m) => ({ default: m.CatalogPage })));
const Analysis = lazy(() => import('./features/finance/AnalysisPage'));
const Movements = lazy(() => import('./features/finance/MovementsPage'));
const Budget = lazy(() => import('./features/finance/BudgetPage'));
const Plans = lazy(() => import('./features/finance/PlansPage'));
const Activities = lazy(() => import('./features/activities/ActivityPage').then((m) => ({ default: m.ActivitiesPage })));
const Calendar = lazy(() => import('./features/activities/ActivityPage').then((m) => ({ default: m.CalendarPage })));
const Nutrition = lazy(() => import('./features/nutrition/NutritionPage'));
const Bloom = lazy(() => import('./features/bloom/BloomPage'));
const routes = [
	{ id: 'bloom', label: 'Bloom', Page: Bloom },
	{ id: 'nutrition', label: 'Nutrizione', Page: Nutrition },
	{ id: 'activities', label: 'Attivit\u00e0', Page: Activities },
	{ id: 'calendar', label: 'Calendario', Page: Calendar },
	{ id: 'movements', label: 'Movimenti', Page: Movements },
	{ id: 'budget', label: 'Budget', Page: Budget },
	{ id: 'plans', label: 'Piani', Page: Plans },
	{ id: 'analysis', label: 'Analisi', Page: Analysis },
	{ id: 'catalog', label: 'Categorie', Page: Catalog },
];
const subscribe = (cb: () => void) => {
	window.addEventListener('hashchange', cb);
	return () => window.removeEventListener('hashchange', cb);
};
const snapshot = () => window.location.hash.slice(1) || 'catalog';
export function App() {
	const id = useSyncExternalStore(subscribe, snapshot),
		route = routes.find((r) => r.id === id) ?? routes.find((r) => r.id === 'catalog')!;
	const Page = route.Page;
	return (
		<div className="app-shell">
			<nav className="navigation" aria-label="Navigazione">
				<span className="brand">LifeOS</span>
				{routes.map((r) => (
					<a href={'#' + r.id} key={r.id} aria-current={r.id === route.id ? 'page' : undefined}>
						{r.label}
					</a>
				))}
			</nav>
			<div className="view">
				<Suspense fallback={<p role="status">Caricamento pagina…</p>}>
					<Page />
				</Suspense>
			</div>
		</div>
	);
}
