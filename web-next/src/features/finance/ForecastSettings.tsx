import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { ForecastResult } from './ForecastResult';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { currentMonth } from '../../core/format';
interface Values {
	saving: number | null;
	horizon: 6 | 12 | 24;
	b13: boolean;
	b14: boolean;
	a13: number | null;
	a14: number | null;
	from: string | null;
}
interface Settings {
	settings: Values;
	token: string;
	clientScope: string;
	configured: boolean;
}
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const n = (x: unknown) => x === null || Number.isFinite(x);
const isForecast = (v: unknown): v is Settings =>
	rec(v) &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	rec(v.settings) &&
	[6, 12, 24].includes(Number(v.settings.horizon)) &&
	n(v.settings.saving) &&
	n(v.settings.a13) &&
	n(v.settings.a14) &&
	typeof v.settings.b13 === 'boolean' &&
	typeof v.settings.b14 === 'boolean' &&
	(v.settings.from === null || typeof v.settings.from === 'string');
const endpoint = '/api/v2/finance/forecast-settings';
const receipt = (v: unknown): v is { status: string } => rec(v) && ['applied', 'stale'].includes(String(v.status));
const mutate = (token: string, settings: Values, scope: string) => postJSON(endpoint, { expectedToken: token, settings }, receipt, scope);
const amount = (v: string) => (v.trim() === '' ? null : Number(v));
export function ForecastSettings() {
	const [open, setOpen] = useState(false),
		[draft, setDraft] = useState<{ settings: Values; token: string } | null>(null);
	const q = useQuery(endpoint, isForecast, open);
	const m = useVersionedMutation(mutate, q.refresh, q.data?.clientScope ?? null);
	const form = draft ?? (q.data ? { settings: q.data.settings, token: q.data.token } : null);
	const stale = !!draft && !!q.data && draft.token !== q.data.token,
		blocked = q.loading || !!q.error || m.saving || m.uncertain || !form;
	const set = (patch: Partial<Values>) => {
		if (form) setDraft({ ...form, settings: { ...form.settings, ...patch } });
	};
	async function save() {
		if (form && !stale && (await m.run(form.token, form.settings))) setDraft(null);
	}
	const s = form?.settings;
	return (
		<Panel title="Previsione patrimonio">
			<Button aria-expanded={open} onClick={() => setOpen(!open)} disabled={m.saving || m.uncertain}>
				Impostazioni previsione
			</Button>
			{open && (
				<div className="nutrition-stack">
					<p className="muted">Il risparmio ordinario esclude bonus e scadenze straordinarie, calcolati separatamente.</p>
					{q.loading && <p role="status">Aggiornamento scenario.</p>}
					{!q.loading && !q.error && <ForecastResult token={q.data?.token ?? null} />}
					{q.error && (
						<>
							<p role="alert">{q.error}</p>
							<Button onClick={q.refresh}>Riprova</Button>
						</>
					)}
					{s && (
						<>
							<label>
								Mese iniziale statistiche
								<input
									type="month"
									max={currentMonth()}
									value={s.from ?? ''}
									onChange={(e) => set({ from: e.target.value || null })}
									disabled={blocked || stale}
								/>
							</label>
							<label>
								Risparmio scenario
								<PrivateMoneyInput
									type="number"
									step="1"
									value={s.saving ?? ''}
									placeholder="Automatico"
									onChange={(e) => set({ saving: amount(e.target.value) })}
									disabled={blocked || stale}
								/>
							</label>
							<label>
								Orizzonte previsione
								<select
									aria-label="Orizzonte previsione"
									value={s.horizon}
									onChange={(e) => set({ horizon: Number(e.target.value) as Values['horizon'] })}
									disabled={blocked || stale}
								>
									<option value={6}>6 mesi</option>
									<option value={12}>12 mesi</option>
									<option value={24}>24 mesi</option>
								</select>
							</label>
							<label className="actions">
								<input type="checkbox" checked={s.b13} onChange={(e) => set({ b13: e.target.checked })} disabled={blocked || stale} />
								Tredicesima (dicembre)
							</label>
							<label>
								Importo tredicesima
								<PrivateMoneyInput
									type="number"
									step="1"
									min="0"
									value={s.a13 ?? ''}
									onChange={(e) => set({ a13: amount(e.target.value) })}
									disabled={blocked || stale || !s.b13}
								/>
							</label>
							<label className="actions">
								<input type="checkbox" checked={s.b14} onChange={(e) => set({ b14: e.target.checked })} disabled={blocked || stale} />
								Quattordicesima (giugno)
							</label>
							<label>
								Importo quattordicesima
								<PrivateMoneyInput
									type="number"
									step="1"
									min="0"
									value={s.a14 ?? ''}
									onChange={(e) => set({ a14: amount(e.target.value) })}
									disabled={blocked || stale || !s.b14}
								/>
							</label>
						</>
					)}
					{stale && <p role="alert">Scenario modificato altrove. Scarta la bozza.</p>}
					{m.notice && <p role="status" data-state-tone={m.noticeTone}>{m.notice}</p>}
					{m.uncertain ? (
						<Button
							disabled={m.saving}
							onClick={() =>
								void m.run().then((ok) => {
									if (ok) setDraft(null);
								})
							}
						>
							Riprova previsione
						</Button>
					) : (
						<div className="actions">
							{draft && (
								<Button disabled={m.saving} onClick={() => setDraft(null)}>
									Annulla
								</Button>
							)}
							<Button variant="primary" disabled={blocked || stale || !draft} onClick={() => void save()}>
								Salva previsione
							</Button>
						</div>
					)}
				</div>
			)}
		</Panel>
	);
}
