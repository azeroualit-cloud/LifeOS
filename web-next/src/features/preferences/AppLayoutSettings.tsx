import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
type Slot = 'finance' | 'bloom';
type Layout = { tabSlot: Slot | null; token: string; clientScope: string; configured: boolean; unsupported: boolean };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isLayout = (v: unknown): v is Layout =>
	record(v) &&
	(v.tabSlot === null || v.tabSlot === 'finance' || v.tabSlot === 'bloom') &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	typeof v.configured === 'boolean' &&
	typeof v.unsupported === 'boolean';
const endpoint = '/api/v2/settings/app-layout';
const receipt = (v: unknown): v is { status: string } => record(v) && ['applied', 'stale'].includes(String(v.status));
const mutate = (token: string, slot: Slot, scope: string) => postJSON(endpoint, { expectedToken: token, tabSlot: slot }, receipt, scope);
export function AppLayoutSettings() {
	const q = useQuery(endpoint, isLayout);
	const [selected, setSelected] = useState<{ value: Slot; token: string } | null>(null);
	const m = useVersionedMutation(mutate, q.refresh, q.data?.clientScope ?? null);
	const value = selected?.value ?? q.data?.tabSlot ?? '';
	const stale = !!selected && !!q.data && selected.token !== q.data.token;
	const blocked = q.loading || !!q.error || !q.data || m.saving || m.uncertain;
	async function save() {
		if (!q.data) return;
		if (await m.run(selected?.token ?? q.data.token, value === 'finance' || value === 'bloom' ? value : undefined)) setSelected(null);
	}
	return (
		<Panel title="Impostazioni iPhone">
			<details>
				<summary>Barra dell'iPhone</summary>
				<div className="nutrition-stack">
					<p className="muted">
						Dashboard, Attività, Calendario e Salute restano fissi. Scegli la quinta scheda; l'altra resta nella Dashboard.
					</p>
					{q.loading && <p role="status">Aggiornamento.</p>}
					{q.error && (
						<>
							<p role="alert">{q.error}</p>
							<Button onClick={q.refresh}>Riprova impostazioni</Button>
						</>
					)}
					{q.data && (
						<>
							<label>
								Quinta scheda iPhone
								<select
									aria-label="Quinta scheda iPhone"
									value={value}
									onChange={(e) => {
										if (e.target.value === 'finance' || e.target.value === 'bloom')
											setSelected({ value: e.target.value, token: q.data!.token });
									}}
									disabled={blocked || stale}
								>
									<option value="">Non impostata</option>
									<option value="finance">Finanza</option>
									<option value="bloom">Bloom</option>
								</select>
							</label>
							{q.data.unsupported && (
								<p role="alert">Preferenza precedente non riconosciuta. Non viene modificata senza una scelta esplicita.</p>
							)}
						</>
					)}
					{stale && (
						<>
							<p role="alert">Preferenza cambiata altrove.</p>
							<Button disabled={m.saving || m.uncertain} onClick={() => setSelected(null)}>
								Scarta bozza
							</Button>
						</>
					)}
					{m.notice && <p role="status" data-state-tone={m.noticeTone}>{m.notice}</p>}
					{m.uncertain ? (
						<Button disabled={m.saving || q.loading} onClick={() => void save()}>
							Riprova barra iPhone
						</Button>
					) : (
						<Button
							variant="primary"
							disabled={blocked || stale || !selected || selected.value === q.data?.tabSlot}
							onClick={() => void save()}
						>
							Salva barra iPhone
						</Button>
					)}
				</div>
			</details>
		</Panel>
	);
}
