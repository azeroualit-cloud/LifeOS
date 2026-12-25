import { useState } from 'react';
import { Button, Panel } from './primitives';
import { catalogAccess, readScoped } from '../core/scopedTransport';
import { isCatalog } from '../features/finance/catalog-types';
export function AccessRecovery() {
	const [loading, setLoading] = useState(false),
		[error, setError] = useState(false);
	async function recover() {
		setLoading(true);
		setError(false);
		try {
			const result = await readScoped(catalogAccess, isCatalog, true);
			if (result.kind !== 'authorized') setError(true);
		} finally {
			setLoading(false);
		}
	}
	return (
		<main className="page">
			<Panel title="Accesso ai dati">
				<p role="alert">Autenticazione richiesta. I dati precedenti sono nascosti.</p>
				<Button onClick={() => void recover()} disabled={loading}>
					Riprova accesso
				</Button>
				{loading && <p role="status">Verifica accesso.</p>}
				{error && <p role="status">Accesso non verificato. Riprova dopo l'autenticazione.</p>}
			</Panel>
		</main>
	);
}
