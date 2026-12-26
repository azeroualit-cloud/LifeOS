import { MonthFilter } from '../../ui/MonthFilter';
import { usePrivateMoney, useFinancePrivate } from '../../core/finance-privacy';
import { useWebLayout, LayoutSettings, layoutGridAttrs } from '../preferences/WebLayout';
import { AlertRules } from './AlertRules';
import { useEffect, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { RulePreview } from './RulePreview';
import { Button, Panel } from '../../ui/primitives';
import { currentMonth } from '../../core/format';
import './alerts.css';
export interface AlertData {
	month: string;
	clientScope: string;
	rules: Record<string, unknown>[];
	log: { id: string; title: string; body: string; at: string }[];
	attention: {
		reference: string | null;
		focused: { id: string; name: string; actualCents: number; averageCents: number; deltaCents: number; observations: number }[];
	};
	recurring?: {
		month: string;
		candidates: {
			ruleId: string;
			categoryId: string;
			name: string;
			actualCents: number;
			averageCents: number;
			deltaPercent: number;
			observations: number;
		}[];
	};
	catalog?: { categories: { id: string; name: string; kind: string; archived: boolean }[] };
	notificationWrites: false;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function isAlertData(v: unknown): v is AlertData {
	return (
		record(v) &&
		typeof v.clientScope === 'string' &&
		Array.isArray(v.rules) &&
		Array.isArray(v.log) &&
		record(v.attention) &&
		Array.isArray(v.attention.focused) &&
		v.notificationWrites === false
	);
}
export default function AlertsPage() {
	const money = usePrivateMoney();
	const hidden = useFinancePrivate();
	const [month, setMonth] = useState(currentMonth),
		[ruleScope, setRuleScope] = useState<string | null>(null),
		{ data, loading, error, refresh, denied, failure } = useQuery('/api/v2/alerts?' + new URLSearchParams({ month }), isAlertData);
	const layout = useWebLayout('alerts', !!data && !denied);
	// Global rule form and its exact in-memory confirmation are independent of
	// the month-specific report. Establish the initial owner from a verified
	// report; retain it only through ordinary loading/transient failures.
	const transient = failure && ['network', 'timeout', 'server', 'rate-limited'].includes(failure.kind);
	const activeRuleScope = denied ? null : (data?.clientScope ?? (loading || transient ? ruleScope : null));
	const reportReady = !!data && !loading && !error && !denied;
	useEffect(() => {
		if (denied || (!data && !loading && !transient)) setRuleScope(null);
		else if (data) setRuleScope(data.clientScope);
	}, [data, loading, denied, transient]);
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Attenzione</p>
					<h1>Avvisi</h1>
				</div>
				<div className="actions">
					<MonthFilter month={month} onMonthChange={setMonth} />
					<Button onClick={refresh} aria-busy={loading} disabled={loading}>
						Aggiorna
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{data && (
				<>
					<Panel title="Spese da tenere d'occhio">
						{data.attention.reference ? (
							<p className="muted">Riferimento: {data.attention.reference}. Confronto solo su mesi osservati.</p>
						) : (
							<p className="muted">Dati insufficienti per il confronto.</p>
						)}
						{data.attention.focused.map((c) => (
							<div className="category-row" key={c.id}>
								<div>
									<strong>{c.name}</strong>
									<p className="muted">
										Media {money(c.averageCents)} · {c.observations} mesi
									</p>
								</div>
								<strong data-value-tone={hidden ? 'neutral' : 'attention'}>{money(c.actualCents)}</strong>
							</div>
						))}
						{data.attention.reference && !data.attention.focused.length && <p>Nessun andamento da segnalare nei dati disponibili.</p>}
					</Panel>
					{data.recurring && month === data.recurring.month && (
						<Panel title="Spese ricorrenti fuori norma">
							<p className="muted">Mese corrente rispetto a 2–3 mesi chiusi osservati. Non è un superamento del budget.</p>
							{data.recurring.candidates.map((c) => (
								<div className="category-row" key={c.ruleId + '|' + c.categoryId}>
									<div>
										<strong>{c.name}</strong>
										<p className="muted">
											Media {money(c.averageCents)} · {c.observations} mesi · +{c.deltaPercent}%
										</p>
									</div>
									<strong data-value-tone={hidden ? 'neutral' : 'attention'}>{money(c.actualCents)}</strong>
								</div>
							))}
							{!data.recurring.candidates.length && <p>Nessun superamento delle soglie ricorrenti nei dati disponibili.</p>}
						</Panel>
					)}
				</>
			)}
			{activeRuleScope && (
				<div className="catalog-grid" {...layoutGridAttrs(layout.layout, 'panels')}>
					<AlertRules
						key={activeRuleScope}
						scope={activeRuleScope}
						reportBlocked={!reportReady}
						reportMonth={reportReady ? month : null}
						onChanged={refresh}
					/>
					{data && (
						<Panel title="Registro avvisi">
							{data.log.length ? (
								data.log.map((r) => (
									<div className="category-row" key={r.id}>
										<div>
											<strong>{hidden ? 'Avviso registrato' : r.title}</strong>
											<p>{hidden ? 'Testo nascosto per privacy' : r.body}</p>
											<small>{r.at}</small>
										</div>
									</div>
								))
							) : (
								<p>Nessun avviso registrato.</p>
							)}
						</Panel>
					)}
				</div>
			)}
			{data && (
				<>
					<RulePreview data={data} />
					<LayoutSettings
						model={layout}
						disabled={loading || !!error || denied}
						description="Scegli densità e numero massimo di colonne di regole e registro. Tutti gli avvisi, le regole e le azioni restano visibili. Il salvataggio vale per questa pagina su tutti i browser."
					/>
				</>
			)}
		</main>
	);
}
