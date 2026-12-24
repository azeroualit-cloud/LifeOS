import { useEffect, useRef, useState } from 'react';
import { Button } from './primitives';
import { SwipeGesture } from './SwipeGesture';
import './release-dialog.css';
const slides = [
	{
		title: 'Un nuovo motore, la stessa LifeOS',
		text: 'Il sito ora usa componenti condivisi e carica soltanto le sezioni che apri.',
		before: 'Un unico file web',
		after: '14 sezioni indipendenti',
	},
	{
		title: 'Categorie che seguono i dati',
		text: 'Rinomina o sposta una categoria senza riscrivere il movimento storico. I report usano il suo ID.',
		before: 'Benzina · nome storico',
		after: 'Carburante · stessa categoria',
	},
	{
		title: 'Analisi e avvisi più pertinenti',
		text: 'Le medie considerano soltanto i mesi chiusi osservati; gli avvisi ricorrenti non ripetono un confronto con una stima fissa. I trasferimenti collegati restano coerenti.',
		before: 'Stima fissa',
		after: '210 e 225 € → media 217,50 €',
	},
	{
		title: 'Diario e nutrienti',
		text: 'Alimenti e integratori seguono le quantità e gli obiettivi del backend; i dati assenti restano distinti dallo zero.',
		before: 'Dati e quantità separati',
		after: '2 capsule · 70 mg (esempio)',
	},
	{
		title: 'Interazioni più naturali',
		text: 'Si animano soltanto le cifre cambiate. Trascinamento, swipe non distruttivi e conferme restano accessibili.',
		before: '120 kcal',
		after: '121 kcal · una cifra',
	},
];
export default function ReleaseDialog({ release }: { release: string }) {
	const ref = useRef<HTMLDialogElement>(null),
		[index, setIndex] = useState(0),
		[open, setOpen] = useState(true);
	const last = slides.length - 1,
		slide = slides[index]!;
	const step = (delta: number) => setIndex((i) => Math.max(0, Math.min(last, i + delta)));
	useEffect(() => {
		const dialog = ref.current,
			previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		if (dialog && !dialog.open) dialog.showModal();
		return () => {
			if (dialog?.open) dialog.close();
			previous?.focus({ preventScroll: true });
		};
	}, []);
	function close() {
		try {
			localStorage.setItem('lifeos-release-seen:' + release, '1');
		} catch {
			/* Storage policy cannot interrupt the app. */
		}
		ref.current?.close();
		setOpen(false);
	}
	if (!open) return null;
	return (
		<dialog
			ref={ref}
			className="release-dialog"
			aria-labelledby="release-heading"
			onCancel={(e) => {
				e.preventDefault();
				close();
			}}
			onKeyDown={(e) => {
				if (e.key === 'ArrowRight') {
					e.preventDefault();
					step(1);
				}
				if (e.key === 'ArrowLeft') {
					e.preventDefault();
					step(-1);
				}
			}}
		>
			<header className="release-header">
				<div>
					<p className="eyebrow">Aggiornamento web</p>
					<h2 id="release-heading">Novità LifeOS</h2>
				</div>
				<Button onClick={close} aria-label="Chiudi novità">
					Chiudi
				</Button>
			</header>
			<SwipeGesture className="release-slide" onLeft={() => step(1)} onRight={() => step(-1)}>
				<div aria-live="polite" aria-atomic="true" key={index} className="release-slide-content">
					<p className="muted">
						{index + 1} / {slides.length}
					</p>
					<h3>{slide.title}</h3>
					<p>{slide.text}</p>
					<div className="release-example">
						<div>
							<small>Prima</small>
							<strong>{slide.before}</strong>
						</div>
						<span aria-hidden="true">→</span>
						<div>
							<small>Adesso</small>
							<strong>{slide.after}</strong>
						</div>
					</div>
				</div>
			</SwipeGesture>
			<div className="release-indicators" aria-label="Scegli scheda">
				{slides.map((item, i) => (
					<Button
						key={item.title}
						aria-label={'Scheda ' + (i + 1) + ': ' + item.title}
						aria-current={i === index ? 'step' : undefined}
						onClick={() => setIndex(i)}
					>
						<span aria-hidden="true" />
					</Button>
				))}
			</div>
			<footer className="release-footer">
				<Button disabled={index === 0} onClick={() => step(-1)}>
					Indietro
				</Button>
				<Button variant="primary" onClick={() => (index === last ? close() : step(1))}>
					{index === last ? 'Fatto' : 'Avanti'}
				</Button>
			</footer>
		</dialog>
	);
}
