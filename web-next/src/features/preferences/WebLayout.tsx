import { useCallback, useMemo, useState, Fragment, type CSSProperties, type ReactNode } from 'react';
import { useQuery } from '../../core/useQuery';
import { postJSON } from '../../core/transport';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { Button } from '../../ui/primitives';
import { ReorderList } from '../../ui/ReorderList';
import {
	defaultWebLayout,
	isWebLayout,
	layoutSpecs,
	visibleLayoutItems,
	type WebLayout,
	type LayoutPage,
	type LayoutGroup,
	type GridColumns,
} from './web-layout-spec.mjs';
import './web-layout.css';
export type { WebLayout };
export type GridProfile = 'metric' | 'panel' | 'rail' | 'macro' | 'stack' | 'budget-metric' | 'budget-detail' | 'filter';
const endpoint = (page: LayoutPage) => '/api/v2/settings/web-layout?' + new URLSearchParams({ page });
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
type LayoutResponse = { page: LayoutPage; layout: WebLayout; token: string; clientScope: string; configured: boolean };
const receipt = (v: unknown): v is { status: string } => record(v) && (v.status === 'applied' || v.status === 'stale');
export function useWebLayout(page: LayoutPage, enabled = true) {
	const decode = useCallback(
		(v: unknown): v is LayoutResponse =>
			record(v) &&
			v.page === page &&
			isWebLayout(page, v.layout) &&
			typeof v.token === 'string' &&
			typeof v.clientScope === 'string' &&
			typeof v.configured === 'boolean',
		[page],
	);
	const query = useQuery(endpoint(page), decode, enabled);
	const defaults = useMemo(() => defaultWebLayout(page), [page]);
	return { ...query, layout: query.data?.layout ?? defaults, page, defaults };
}
export function LayoutSettings({
	model,
	disabled = false,
	description,
}: {
	model: ReturnType<typeof useWebLayout>;
	disabled?: boolean;
	description?: string;
}) {
	const { page, data, refresh, loading, error, layout, defaults } = model;
	const [draft, setDraft] = useState<{ layout: WebLayout; token: string } | null>(null);
	const selected = draft?.layout ?? layout;
	const mutation = useVersionedMutation(
		(token: string, command: WebLayout, scope: string) =>
			postJSON(endpoint(page), { expectedToken: token, layout: command }, receipt, scope),
		refresh,
		data?.clientScope ?? null,
	);
	const stale = !!draft && !!data && draft.token !== data.token;
	const blocked = disabled || loading || !!error || !data || mutation.saving || mutation.uncertain || stale;
	function change(next: WebLayout) {
		if (data && !blocked) setDraft({ layout: next, token: draft?.token ?? data.token });
	}
	function groupChange(key: string, g: LayoutGroup) {
		change({ ...selected, groups: { ...selected.groups, [key]: g } });
	}
	async function save() {
		if (await (mutation.uncertain ? mutation.run() : mutation.run(draft?.token, draft?.layout))) setDraft(null);
	}
	return (
		<details className="web-layout-settings">
			<summary>Personalizza vista</summary>
			<div className="web-layout-editor">
				<p className="muted">
					{description ??
						"Scegli quali dati visualizzare, l'ordine e la griglia. Il salvataggio vale per questa pagina su tutti i browser. I dati sottostanti non cambiano."}
				</p>
				{loading && <p role="status">Caricamento configurazione.</p>}
				{error && (
					<>
						<p role="alert">Preferenze non disponibili: viene mostrata la vista predefinita.</p>
						<Button onClick={refresh}>Riprova configurazione</Button>
					</>
				)}
				{data && (
					<>
						<label className="web-layout-field">
							Densità
							<select
								aria-label="Densità vista"
								value={selected.density}
								disabled={blocked}
								onChange={(e) => {
									if (e.target.value === 'compact' || e.target.value === 'comfortable') change({ ...selected, density: e.target.value });
								}}
							>
								<option value="comfortable">Standard</option>
								<option value="compact">Compatta</option>
							</select>
						</label>
						<div className="web-layout-groups">
							{Object.entries(layoutSpecs[page]).map(([key, spec]) => {
								const g = selected.groups[key]!;
								return (
									<fieldset className="web-layout-group" key={key}>
										<legend>{spec.label}</legend>
										{spec.maxColumns > 1 && (
											<label className="web-layout-field">
												Colonne (massimo)
												<select
													aria-label={'Colonne ' + spec.label}
													value={String(g.columns)}
													disabled={blocked}
													onChange={(e) =>
														groupChange(key, {
															...g,
															columns: (e.target.value === 'auto' ? 'auto' : Number(e.target.value)) as GridColumns,
														})
													}
												>
													<option value="auto">Automatiche</option>
													{Array.from({ length: spec.maxColumns }, (_, i) => (
														<option value={i + 1} key={i + 1}>
															{i + 1}
														</option>
													))}
												</select>
											</label>
										)}
										{spec.items.length > 0 && (
											<ReorderList
												items={g.order.map((id) => spec.items.find((i) => i.id === id)!)}
												disabled={blocked}
												onReorder={(order) => groupChange(key, { ...g, order })}
												render={(id) => {
													const item = spec.items.find((i) => i.id === id)!;
													const required = item.hideable === false;
													const label = item.label;
													return (
														<label className="web-layout-toggle">
															<input
																type="checkbox"
																aria-label={'Mostra ' + label + (required ? ' (sempre visibile)' : '')}
																checked={!g.hidden.includes(id)}
																disabled={blocked || required}
																onChange={(e) =>
																	!required &&
																	groupChange(key, {
																		...g,
																		hidden: e.target.checked ? g.hidden.filter((x) => x !== id) : [...g.hidden, id],
																	})
																}
															/>
															{required ? (
																<span>
																	{label}
																	<small className="muted"> · Sempre visibile</small>
																</span>
															) : (
																label
															)}
														</label>
													);
												}}
											/>
										)}
									</fieldset>
								);
							})}
						</div>
					</>
				)}
				{stale && <p role="alert">Configurazione modificata altrove. Scarta la bozza prima di scegliere di nuovo.</p>}
				{mutation.notice && <p role="status" data-state-tone={mutation.noticeTone}>{mutation.notice}</p>}
				<div className="actions web-layout-actions">
					<Button disabled={blocked} onClick={() => change(defaults)}>
						Ripristina predefiniti
					</Button>
					<Button disabled={!draft || mutation.saving || mutation.uncertain} onClick={() => setDraft(null)}>
						Scarta bozza
					</Button>
					{mutation.uncertain ? (
						<Button disabled={disabled || mutation.saving || loading} onClick={() => void save()}>
							Riprova salvataggio vista
						</Button>
					) : (
						<Button variant="primary" disabled={blocked || !draft} onClick={() => void save()}>
							Salva vista
						</Button>
					)}
				</div>
			</div>
		</details>
	);
}
export function LayoutGrid({
	layout,
	group,
	className,
	profile = 'panel',
	style,
	render,
}: {
	layout: WebLayout;
	group: string;
	className: string;
	profile?: GridProfile;
	style?: CSSProperties | undefined;
	render: (id: string) => ReactNode;
}) {
	const items = visibleLayoutItems(layout, group);
	if (!items.length) return null;
	return (
		<div className={className} style={style} {...layoutGridAttrs(layout, group, profile)}>
			<LayoutSequence layout={layout} group={group} render={render} />
		</div>
	);
}

export function layoutGridAttrs(layout: WebLayout, group: string, profile: GridProfile = 'panel') {
	return {
		'data-layout-profile': profile,
		'data-layout-group': group,
		'data-web-columns': layout.groups[group]?.columns ?? 'auto',
		'data-web-density': layout.density,
	};
}
export function LayoutSequence({ layout, group, render }: { layout: WebLayout; group: string; render: (id: string) => ReactNode }) {
	return (
		<>
			{visibleLayoutItems(layout, group).map((id) => (
				<Fragment key={id}>{render(id)}</Fragment>
			))}
		</>
	);
}
