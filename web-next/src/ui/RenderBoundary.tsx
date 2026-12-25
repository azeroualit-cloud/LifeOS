import { Component, type ReactNode, useLayoutEffect, useRef } from 'react';
import { Button } from './primitives';

type BoundaryProps = { children: ReactNode; fallback: ReactNode };
// Suspense covers pending imports, not rejected imports. Reset at the route key rather than at the application root.
export class RenderBoundary extends Component<BoundaryProps, { failed: boolean }> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	render() {
		return this.state.failed ? this.props.fallback : this.props.children;
	}
}

export function RouteUnavailable({ label }: { label: string }) {
	const heading = useRef<HTMLHeadingElement>(null);
	useLayoutEffect(() => {
		window.scrollTo({ top: 0, behavior: 'instant' });
		heading.current?.focus({ preventScroll: true });
	}, []);
	return (
		<main className="page">
			<header className="page-header">
				<h1 ref={heading} tabIndex={-1}>
					{label} non disponibile
				</h1>
			</header>
			<section className="panel">
				<div role="alert">
					<p>Non siamo riusciti a caricare questa sezione. Puoi continuare a usare le altre sezioni.</p>
				</div>
				<p className="muted">
					Ricaricare la pagina ritenta il caricamento dei file. Eventuali modifiche non salvate potrebbero andare perse.
				</p>
				<Button type="button" variant="primary" onClick={() => window.location.reload()}>
					Ricarica pagina
				</Button>
			</section>
		</main>
	);
}
