import { routeId } from './core/routePeriod';
import { useAppAccessLease } from './core/appAccessLease';
import { AccessRecovery } from './ui/AccessRecovery';
import { useFloatingNavInsets } from './ui/useFloatingNavInsets';
import { useNavigationReveal } from './ui/useNavigationReveal';
import { RenderBoundary, RouteUnavailable } from './ui/RenderBoundary';
import { FinancePrivacyToggle } from './ui/FinancePrivacyToggle';
import { publishedRelease } from './core/published-release';
import { useFloatingGlass } from './ui/glass/useFloatingGlass';
import { ThemeSelect } from './ui/ThemeSelect';
import { lazy, Suspense, useSyncExternalStore, useEffect, useRef, useLayoutEffect, useState } from 'react';
const ReleaseDialog = lazy(() => import('./ui/ReleaseDialog'));
const initialRelease = publishedRelease();
const Catalog = lazy(() => import('./features/finance/CatalogPage').then((m) => ({ default: m.CatalogPage })));
const Analysis = lazy(() => import('./features/finance/AnalysisPage'));
const Movements = lazy(() => import('./features/finance/MovementsPage'));
const Budget = lazy(() => import('./features/finance/BudgetPage'));
const Plans = lazy(() => import('./features/finance/PlansPage'));
const Activities = lazy(() => import('./features/activities/ActivityPage').then((m) => ({ default: m.ActivitiesPage })));
const Calendar = lazy(() => import('./features/activities/ActivityPage').then((m) => ({ default: m.CalendarPage })));
const Nutrition = lazy(() => import('./features/nutrition/NutritionPage'));
const Bloom = lazy(() => import('./features/bloom/BloomPage'));
const Dashboard = lazy(() => import('./features/dashboard/DashboardPage'));
const Overview = lazy(() => import('./features/finance/OverviewPage'));
const Health = lazy(() => import('./features/health/HealthPage'));
const Alerts = lazy(() => import('./features/alerts/AlertsPage'));
const Guide = lazy(() => import('./features/guide/GuidePage'));
import { Sidebar } from './ui/Sidebar';
import { MobileNavigation } from './ui/MobileNavigation';
import { MobileSidebar } from './ui/MobileSidebar';
const desktop = matchMedia('(min-width: 768px)');
const subscribeDesktop = (cb: () => void) => {
	desktop.addEventListener('change', cb);
	return () => desktop.removeEventListener('change', cb);
};
const routes = [
	{ id: 'dashboard', label: 'Dashboard', Page: Dashboard },
	{ id: 'calendar', label: 'Calendario', Page: Calendar },
	{ id: 'activities', label: 'Attivit\u00e0', Page: Activities },
	{ id: 'nutrition', label: 'Nutrizione', Page: Nutrition },
	{ id: 'overview', label: 'Finanza', Page: Overview },
	{ id: 'bloom', label: 'Bloom', Page: Bloom },
	{ id: 'stats', label: 'Salute', Page: Health },
	{ id: 'movements', label: 'Movimenti', Page: Movements },
	{ id: 'budget', label: 'Budget', Page: Budget },
	{ id: 'plans', label: 'Piani', Page: Plans },
	{ id: 'analysis', label: 'Analisi', Page: Analysis },
	{ id: 'catalog', label: 'Categorie', Page: Catalog },
	{ id: 'alerts', label: 'Avvisi', Page: Alerts },
	{ id: 'guide', label: 'Guida', Page: Guide },
];
const subscribe = (cb: () => void) => {
	window.addEventListener('hashchange', cb);
	return () => window.removeEventListener('hashchange', cb);
};
const snapshot = () => routeId(window.location.hash);
function RouteFocus({ id, onReady }: { id: string; onReady: (ready: boolean) => void }) {
	useLayoutEffect(() => {
		window.scrollTo({ top: 0, behavior: 'instant' });
		const heading = document.querySelector<HTMLElement>('.view h1');
		if (heading) {
			heading.tabIndex = -1;
			heading.focus({ preventScroll: true });
		}
	}, [id]);
	useEffect(() => onReady(true), [onReady]);
	return null;
}
export function App() {
	const id = useSyncExternalStore(subscribe, snapshot),
		route = routes.find((r) => r.id === id) ?? routes.find((r) => r.id === 'dashboard')!;
	const Page = route.Page;
	const { snapshot: access } = useAppAccessLease();
	useEffect(() => {
		document.title = 'LifeOS · ' + route.label;
	}, [route.label]);
	const nav = useRef<HTMLElement>(null);
	const useRail = useSyncExternalStore(
		subscribeDesktop,
		() => desktop.matches && new URLSearchParams(location.search).get('sidebar') !== '0',
	);
	const mobilePreview = useSyncExternalStore(
		subscribeDesktop,
		() => !desktop.matches && new URLSearchParams(location.search).get('mobileNav') === '1',
	);
	const mobileSidebar = useSyncExternalStore(
		subscribeDesktop,
		() => !desktop.matches && !['1', 'legacy'].includes(new URLSearchParams(location.search).get('mobileNav') ?? ''),
	);
	const [routeReady, setRouteReady] = useState(false);
	useFloatingGlass(nav, routeReady);
	useFloatingNavInsets(nav);
	useNavigationReveal(nav, route.id);
	return (
		<div className={useRail ? 'app-shell desktop-workspace' : mobileSidebar ? 'app-shell mobile-sidebar-shell' : 'app-shell'}>
			<nav
				ref={nav}
				className={mobileSidebar ? 'navigation mobile-sidebar-preview' : mobilePreview ? 'navigation mobile-nav-preview' : 'navigation'}
				aria-label="Navigazione"
			>
				{mobileSidebar ? (
					<MobileSidebar routes={routes} active={route.id} />
				) : mobilePreview ? (
					<MobileNavigation routes={routes} active={route.id} />
				) : (
					<>
						{useRail ? (
							<div className="sidebar-heading">
								<span className="brand">LifeOS</span>
								<FinancePrivacyToggle />
							</div>
						) : (
							<>
								<span className="brand">LifeOS</span>
								<FinancePrivacyToggle />
							</>
						)}
						{useRail ? (
							<Sidebar routes={routes} active={route.id} />
						) : (
							routes.map((r) => (
								<a href={'#' + r.id} key={r.id} aria-current={r.id === route.id ? 'page' : undefined}>
									{r.label}
								</a>
							))
						)}
						<ThemeSelect />
					</>
				)}
			</nav>
			<div className="view">
				<RenderBoundary key={route.id + ':' + access.epoch} fallback={<RouteUnavailable label={route.label} />}>
					<Suspense fallback={<p role="status">Caricamento pagina…</p>}>
						{access.status === 'denied' && route.id !== 'guide' ? <AccessRecovery /> : <Page />}
						<RouteFocus onReady={setRouteReady} id={route.id + (access.status === 'denied' ? ':recovery' : ':page')} />
					</Suspense>
				</RenderBoundary>
			</div>
			{initialRelease && (
				<RenderBoundary fallback={null}>
					<Suspense fallback={null}>
						<ReleaseDialog release={initialRelease} />
					</Suspense>
				</RenderBoundary>
			)}
		</div>
	);
}
