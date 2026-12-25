import { Suspense, type ReactNode } from 'react';
import { RenderBoundary } from '../../ui/RenderBoundary';
import { Button } from '../../ui/primitives';

// A secondary chunk failing must not replace the primary diary or app shell.
export function OptionalNutritionMode({ children, onCancel }: { children: ReactNode; onCancel: () => void }) {
	return (
		<RenderBoundary
			fallback={
				<section className="panel">
					<p role="alert">Sezione nutrizione non disponibile.</p>
					<div className="actions">
						<Button onClick={onCancel}>Torna al diario</Button>
						<Button onClick={() => window.location.reload()}>Ricarica pagina</Button>
					</div>
				</section>
			}
		>
			<Suspense
				fallback={
					<div>
						<p role="status">Caricamento sezione nutrizione...</p>
						<Button onClick={onCancel}>Annulla caricamento</Button>
					</div>
				}
			>
				{children}
			</Suspense>
		</RenderBoundary>
	);
}
