import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { Button } from '../../ui/primitives';
type Preview = { ok: boolean; cached: boolean; title: string; description: string; host: string; image: null };
const decode = (v: unknown): v is Preview =>
	!!v &&
	typeof v === 'object' &&
	typeof (v as Preview).ok === 'boolean' &&
	typeof (v as Preview).cached === 'boolean' &&
	['title', 'description', 'host'].every((k) => typeof (v as Record<string, unknown>)[k] === 'string') &&
	(v as Preview).image === null;
export function CachedLinkPreview({ id }: { id: string }) {
	const [open, setOpen] = useState(false),
		q = useQuery('/api/v2/bloom/link-preview?' + new URLSearchParams({ id }), decode, open);
	return (
		<div>
			<Button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
				Anteprima link salvato
			</Button>
			{open && (
				<div>
					{q.loading && <p role="status">Leggo anteprima salvata.</p>}
					{q.error && <p role="alert">Anteprima non disponibile.</p>}
					{q.data &&
						(q.data.ok ? (
							<>
								<strong>{q.data.title || q.data.host}</strong>
								<p>{q.data.description}</p>
								<small>Anteprima dalla cache, non aggiornata online.</small>
							</>
						) : (
							<p>Nessuna anteprima salvata. Il sito esterno non è stato contattato.</p>
						))}
				</div>
			)}
		</div>
	);
}
