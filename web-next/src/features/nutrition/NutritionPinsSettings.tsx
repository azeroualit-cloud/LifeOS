import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { postJSON } from '../../core/transport';
import { Button } from '../../ui/primitives';
import { ReorderList } from '../../ui/ReorderList';
import {
	defaultNutritionPins,
	isNutritionPins,
	maxNutrientPins,
	nutritionPinsPage,
	type NutritionPins,
} from '../preferences/web-layout-spec.mjs';
import type { Nutrient } from './api';

const endpoint = '/api/v2/settings/web-layout?page=' + nutritionPinsPage;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
type Response = { page: typeof nutritionPinsPage; layout: NutritionPins; token: string; clientScope: string; configured: boolean };
const decode = (v: unknown): v is Response =>
	record(v) &&
	v.page === nutritionPinsPage &&
	isNutritionPins(v.layout) &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	typeof v.configured === 'boolean';
const receipt = (v: unknown): v is { status: string } => record(v) && (v.status === 'applied' || v.status === 'stale');
const mutate = (token: string, layout: NutritionPins, scope: string) =>
	postJSON(endpoint, { expectedToken: token, layout }, receipt, scope);
export function useNutritionPins(scope: string) {
	const q = useQuery(endpoint, decode);
	const valid = q.data?.clientScope === scope ? q.data : null;
	const error = q.error || (q.data && !valid ? 'Preferenze non verificate per questa sessione.' : '');
	return { ...q, data: valid, error, layout: valid?.layout ?? defaultNutritionPins() };
}

export function NutritionPinsSettings({ model, nutrients }: { model: ReturnType<typeof useNutritionPins>; nutrients: Nutrient[] }) {
	const [draft, setDraft] = useState<{ layout: NutritionPins; token: string } | null>(null);
	const { data, error, loading, refresh, layout } = model;
	const value = draft?.layout ?? layout;
	const mutation = useVersionedMutation(mutate, refresh, data?.clientScope ?? null);
	const stale = !!draft && !!data && draft.token !== data.token;
	const blocked = loading || !!error || !data || mutation.saving || mutation.uncertain || stale;
	const names = new Map(nutrients.map((n) => [n.key, n.name]));
	const addControl = useRef<HTMLSelectElement>(null),
		restoreAddFocus = useRef(false);
	useLayoutEffect(() => {
		if (restoreAddFocus.current) {
			restoreAddFocus.current = false;
			addControl.current?.focus();
		}
	}, [value.ids.length]);
	function change(ids: string[]) {
		if (!blocked && data)
			setDraft({ token: draft?.token ?? data.token, layout: ids.length ? { version: 1, mode: 'pinned', ids } : defaultNutritionPins() });
	}
	async function save() {
		if (await (mutation.uncertain ? mutation.run() : mutation.run(draft?.token, draft?.layout))) setDraft(null);
	}
	return (
		<details className="web-layout-settings">
			<summary>Personalizza micronutrienti</summary>
			<div className="web-layout-editor">
				<p className="muted">
					Scegli fino a quattro micronutrienti da tenere in vista, nell'ordine che preferisci. In automatico si mostrano fino a quattro
					apporti registrati con la percentuale più bassa. La lista completa non cambia.
				</p>
				{loading && <p role="status">Caricamento preferenze micronutrienti.</p>}
				{error && <Button onClick={refresh}>Riprova preferenze micronutrienti</Button>}
				{data && (
					<>
						<label className="web-layout-field">
							Aggiungi micronutriente
							<select
								ref={addControl}
								aria-label="Aggiungi micronutriente"
								value=""
								disabled={blocked || value.ids.length >= maxNutrientPins}
								onChange={(e) => {
									const id = e.target.value;
									if (id && names.has(id) && !value.ids.includes(id) && value.ids.length < maxNutrientPins) change([...value.ids, id]);
								}}
							>
								<option value="">Seleziona</option>
								{nutrients.map((n) => (
									<option key={n.key} value={n.key} disabled={value.ids.includes(n.key)}>
										{n.name}
									</option>
								))}
							</select>
						</label>
						<p className="muted">
							{value.mode === 'auto' ? 'Riepilogo automatico' : value.ids.length + ' di ' + maxNutrientPins + ' selezionati'}
						</p>
						{value.ids.length > 0 && (
							<ReorderList
								items={value.ids.map((id) => ({ id, label: names.get(id) ?? id }))}
								disabled={blocked}
								onReorder={change}
								render={(id) => (
									<div className="actions">
										<span>{names.get(id) ?? id}</span>
										<Button
											disabled={blocked}
											aria-label={'Rimuovi ' + (names.get(id) ?? id)}
											onClick={() => {
												restoreAddFocus.current = true;
												change(value.ids.filter((x) => x !== id));
											}}
										>
											Rimuovi
										</Button>
									</div>
								)}
							/>
						)}
					</>
				)}
				{stale && <p role="alert">Preferenze modificate altrove. Scarta la bozza prima di continuare.</p>}
				{mutation.notice && <p role="status" data-state-tone={mutation.noticeTone}>{mutation.notice}</p>}
				<div className="actions web-layout-actions">
					<Button disabled={blocked || value.mode === 'auto'} onClick={() => change([])}>
						Ripristina automatico
					</Button>
					<Button disabled={!draft || mutation.saving || mutation.uncertain} onClick={() => setDraft(null)}>
						Scarta bozza micronutrienti
					</Button>
					{mutation.uncertain ? (
						<Button disabled={mutation.saving || loading || !!error || !data} onClick={() => void save()}>
							Riprova salvataggio micronutrienti
						</Button>
					) : (
						<Button variant="primary" disabled={blocked || !draft} onClick={() => void save()}>
							Salva micronutrienti
						</Button>
					)}
				</div>
			</div>
		</details>
	);
}
