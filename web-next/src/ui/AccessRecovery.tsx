import { useEffect, useRef, useState } from 'react';
import { Button } from './primitives';
import { catalogAccess, readScoped } from '../core/scopedTransport';
import { isCatalog } from '../features/finance/catalog-types';
export function AccessRecovery() {
	const [loading, setLoading] = useState(false),
		[error, setError] = useState('');
	const reader = useRef<AbortController | null>(null);
	useEffect(() => () => reader.current?.abort(), []);
	async function recover() {
		if (reader.current) return;
		const controller = new AbortController();
		reader.current = controller;
		setLoading(true);
		setError('');
		try {
			const result = await readScoped(catalogAccess, isCatalog, true, controller.signal);
			if (!controller.signal.aborted && result.kind !== 'authorized')
				setError(result.timedOut ? 'Tempo di attesa esaurito. Riprova accesso.' : "Accesso non verificato. Riprova dopo l'autenticazione.");
		} finally {
			reader.current = null;
			if (!controller.signal.aborted) setLoading(false);
		}
	}
	return (
		<main className="page">
			<section className="panel" aria-labelledby="access-recovery-heading">
				<h1 id="access-recovery-heading">Accesso ai dati</h1>
				<p role="alert">Autenticazione richiesta. I dati precedenti sono nascosti.</p>
				<Button onClick={() => void recover()} disabled={loading}>
					Riprova accesso
				</Button>
				{loading && <p role="status">Verifica accesso.</p>}
				{error && <p role="status">{error}</p>}
			</section>
		</main>
	);
}
