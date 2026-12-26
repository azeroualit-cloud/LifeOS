import { Panel } from '../../ui/primitives';
import './guide.css';
const guides = [
	['Dashboard', 'Riepilogo dei dati registrati, agenda e abitudini. Il dato assente non viene mostrato come zero.', '#dashboard'],
	[
		'Finanza',
		'Movimenti e categorie condividono identificativi stabili; il saldo si ricostruisce da una rilevazione verificata.',
		'#overview',
	],
	[
		'Nutrizione',
		'Alimenti e integratori sono distinti; i micronutrienti sono per porzione. Non sommare due volte le copie in Salute.',
		'#nutrition',
	],
	[
		'Bloom',
		'Testo principale e appunti sono campi separati. La nota si apre a pagina intera; categorie e allegati restano associati.',
		'#bloom',
	],
	['Avvisi', 'Le simulazioni IF/AND/OR non attivano notifiche. Le regole esistenti restano separate.', '#alerts'],
];
export default function GuidePage() {
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">LifeOS</p>
					<h1>Guida</h1>
				</div>
			</header>
			<div className="catalog-grid guide-grid">
				{guides.map(([title, text, href]) => (
					<Panel key={title} title={title!}>
						<p>{text}</p>
						<a href={href}>Apri {title}</a>
					</Panel>
				))}
			</div>
			<Panel title="Sincronizzazione">
				<p>
					I dati LifeOS sono registrati sul servizio condiviso. Controlla la data selezionata e aggiorna la pagina per leggere i valori più
					recenti. I campioni Apple Salute possono arrivare dopo il diario: verifica la fonte in Salute prima di confrontare i totali.
				</p>
			</Panel>
		</main>
	);
}
