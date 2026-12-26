// Use the actual navigation surface before interacting with a route or privacy.
// This helper changes the UI path, never domain assertions or expected data.
export async function revealNav(page) {
	const drawer = page.getByRole('dialog', { name: 'Navigazione LifeOS' });
	if (await drawer.isVisible()) return drawer;
	const navigation = page.getByRole('navigation', { name: 'Navigazione' });
	await navigation.waitFor();
	const trigger = page.getByRole('button', { name: 'Apri navigazione' });
	if (await trigger.isVisible()) {
		await trigger.click();
		await drawer.waitFor();
		return drawer;
	}
	return navigation;
}
export async function navLink(page, name, first = false) {
	const nav = await revealNav(page);
	const link = nav.getByRole('link', { name, exact: true });
	await (first ? link.first() : link).click();
}
export async function closeNav(page) {
	const drawer = page.getByRole('dialog', { name: 'Navigazione LifeOS' });
	if (await drawer.isVisible()) await drawer.getByRole('button', { name: 'Chiudi navigazione' }).click();
}
export async function togglePrivacy(page) {
	const nav = await revealNav(page);
	await nav.getByRole('button', { name: 'Nascondi importi', exact: true }).click();
	await closeNav(page);
}
