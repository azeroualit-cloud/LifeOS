import { useEffect, useRef, useState } from 'react';
import { Button } from './primitives';
import { SwipeGesture } from './SwipeGesture';
import { currentRelease, currentSlides, designRelease } from '../core/published-release';
import './release-dialog.css';
const reworkSlides = [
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
		title: 'Analisi e anteprima avvisi',
		text: 'Le medie considerano soltanto i mesi chiusi osservati. Le regole IF/AND/OR si possono valutare senza inviare notifiche. I trasferimenti collegati restano coerenti.',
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
const designSlides = [
	{
		title: 'Navigazione più chiara',
		text: 'Le sezioni sono organizzate per gruppi nella sidebar desktop. Finanza si espande senza nascondere le sue pagine; la navigazione mobile resta familiare.',
		before: 'Elenco piatto',
		after: 'Gruppi e sottosezioni',
	},
	{
		title: 'Nutrizione in primo piano',
		text: 'Calorie, macronutrienti e diario hanno la priorità. Tutti i 30 micronutrienti restano consultabili; i dati parziali sono segnalati senza trasformarli in una diagnosi di carenza.',
		before: 'Dettagli con lo stesso peso',
		after: 'Riepilogo e diario prima',
	},
	{
		title: 'Finanza: prima i flussi',
		text: 'Verde per entrate, rosso per spese; i trasferimenti restano neutri. Il budget ha lo stesso significato nelle tre viste. Mesi senza osservazioni e importi nascosti non ricevono colori fuorvianti.',
		before: 'Saldo e dettagli insieme',
		after: 'Flussi del mese prima',
	},
	{
		title: 'Le azioni che servono subito',
		text: 'Agenda più compatta, incontri con azioni affiancate, Salva nota in alto e pagamenti da completare prima dello storico. Le bozze offline restano modificabili senza invii automatici.',
		before: 'Azioni disperse',
		after: 'Azioni principali in evidenza',
	},
	{
		title: 'Materiali e movimento',
		text: 'Vetro solo sugli elementi flottanti, meno testo di sfondo visibile, colori con significato e cifre animate singolarmente. Il caricamento riserva spazio senza inventare dati; il movimento ridotto è rispettato.',
		before: 'Feedback meno uniforme',
		after: 'Contrasto e movimento coerenti',
	},
];
export default function ReleaseDialog({ release }: { release: string }) {
	const slides = release === currentRelease ? currentSlides : release === designRelease ? designSlides : reworkSlides;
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
			{last > 0 && (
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
			)}
			<footer className="release-footer">
				{last > 0 && (
					<Button disabled={index === 0} onClick={() => step(-1)}>
						Indietro
					</Button>
				)}
				<Button variant="primary" onClick={() => (index === last ? close() : step(1))}>
					{index === last ? 'Fatto' : 'Avanti'}
				</Button>
			</footer>
		</dialog>
	);
}
