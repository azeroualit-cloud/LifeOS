export type NavigationRoute = { id: string; label: string };
export const navigationGroups = {
	organization: { label: 'Organizzazione', ids: ['dashboard', 'calendar', 'activities', 'bloom'] },
	health: { label: 'Benessere', ids: ['nutrition', 'stats'] },
	finance: { label: 'Finanze', ids: ['overview', 'movements', 'budget', 'plans', 'analysis', 'catalog'] },
	tools: { label: 'Strumenti', ids: ['alerts', 'guide'] },
};
export const navigationGroupList = Object.values(navigationGroups);
const grouped = new Set(navigationGroupList.flatMap((group) => group.ids));
export function ungroupedNavigationRoutes(routes: NavigationRoute[]) {
	return routes.filter((route) => !grouped.has(route.id));
}
