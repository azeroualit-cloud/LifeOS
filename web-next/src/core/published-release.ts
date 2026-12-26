import releaseManifest from './release-manifest.json';
export const reworkRelease = 'lifeos-rework-v2-20261224';
export const designRelease = 'lifeos-web-quality-20261226';
export const currentRelease = releaseManifest.id;
export const currentSlides = releaseManifest.slides;
// The build itself is not a publication signal. The release controller inserts
// this meta only into the verified artifact served by the approved live origin.
export function publishedRelease(): string | null {
	if (location.origin !== 'https://lifeos.a-zeroual-it.workers.dev') return null;
	const id = document.querySelector<HTMLMetaElement>('meta[name="lifeos-published-release"]')?.content;
	if (id !== reworkRelease && id !== designRelease && id !== currentRelease) return null;
	try {
		return localStorage.getItem('lifeos-release-seen:' + id) === '1' ? null : id;
	} catch {
		return null;
	}
}
