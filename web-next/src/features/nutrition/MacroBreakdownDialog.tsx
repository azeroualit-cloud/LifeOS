import { useEffect, useId, useRef } from 'react';
import { Button } from '../../ui/primitives';
import { formatAmount, macroLabels, unitLabel, type MacroKey, type NutritionDay } from './api';
import './macro-breakdown.css';

const pct = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 1 });
const time = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });

export function MacroBreakdownDialog({ data, macro, onClose }: { data: NutritionDay; macro: MacroKey; onClose: () => void }) {
	const dialog = useRef<HTMLDialogElement>(null),
		title = useId();
	useEffect(() => {
		const el = dialog.current;
		if (el && !el.open) el.showModal();
	}, []);
	const total = data.macros[macro].amount;
	const unit = macro === 'calories' ? 'kcal' : 'g';
	// Use the checked day DTO; don't derive a second nutrition total or include Apple Health samples.
	const unknown = data.entries.filter((e) => e[macro] === null || e.app.nutritionNotDeclared === true);
	const unknownIds = new Set(unknown.map((e) => e.id));
	const known = data.entries.filter((e) => !unknownIds.has(e.id));
	const rows = known.filter((e) => (e[macro] ?? 0) > 0).sort((a, b) => b[macro]! - a[macro]!);
	const sum = known.reduce((n, e) => n + (e[macro] ?? 0), 0);
	// Reconciliation only gates the display of percentages. The amount is always the authoritative API total.
	const matches = total !== null && Math.abs(sum - total) <= Math.max(1e-8, Math.max(sum, total) * Number.EPSILON * known.length * 8);
	const canShare = matches && total! > 0;
	const zeroCount = known.length - rows.length;
	const partial = unknown.length > 0 || data.macros[macro].partial === true;
	return (
		<dialog ref={dialog} className="macro-breakdown-dialog" aria-labelledby={title} onClose={onClose}>
			<header className="macro-breakdown-heading">
				<h2 id={title}>Fonti di {macroLabels[macro]}</h2>
				<Button aria-label="Chiudi dettaglio" onClick={() => dialog.current?.close()}>
					Chiudi
				</Button>
			</header>
			<div className="macro-breakdown-total">
				<span className="muted">Totale registrato</span>
				<strong data-macro-total>{total === null ? 'Non disponibile' : `${formatAmount(total)} ${unit}`}</strong>
				{partial && <small data-state-tone="attention">Dato parziale: alcune voci non dichiarano questo valore.</small>}
				{total !== null && !matches && (
					<small data-state-tone="attention">Quote non disponibili: le fonti non coincidono con il totale registrato.</small>
				)}
			</div>
			{rows.length ? (
				<ol className="macro-breakdown-list" aria-label="Contributi in ordine decrescente">
					{rows.map((entry) => (
						<li key={entry.id} data-macro-contributor>
							<div className="macro-breakdown-name">
								<strong data-food-name>{entry.name || 'Voce senza nome'}</strong>
								<small className="muted">
									{entry.kind === 'supplement' ? 'Integratore · ' : entry.manual ? 'Voce manuale · ' : ''}
									{time.format(new Date(entry.at))}
									{entry.quantity !== null ? ` · ${formatAmount(entry.quantity)} ${unitLabel(entry.unit, entry.quantity)}` : ''}
								</small>
							</div>
							<div className="macro-breakdown-number">
								<strong>
									{formatAmount(entry[macro])} {unit}
								</strong>
								{canShare && <small data-macro-share>{pct.format(entry[macro]! / total!)}</small>}
							</div>
							{canShare && (
								<span className="macro-breakdown-bar" aria-hidden="true">
									<span style={{ inlineSize: `${Math.min(100, (entry[macro]! / total!) * 100)}%` }} />
								</span>
							)}
						</li>
					))}
				</ol>
			) : (
				<p className="muted">{total === null ? 'Nessun valore noto.' : 'Nessun contributo positivo registrato.'}</p>
			)}
			{zeroCount > 0 && (
				<p className="muted">
					{zeroCount} {zeroCount === 1 ? 'voce con valore zero' : 'voci con valore zero'}.
				</p>
			)}
			{unknown.length > 0 && (
				<section data-macro-unknown className="macro-breakdown-unknown">
					<h3>Valori non dichiarati</h3>
					<ul>
						{unknown.map((e) => (
							<li key={e.id}>{e.name || 'Voce senza nome'}</li>
						))}
					</ul>
				</section>
			)}
		</dialog>
	);
}
