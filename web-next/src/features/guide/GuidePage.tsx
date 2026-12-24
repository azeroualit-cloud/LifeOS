import { Panel } from '../../ui/primitives';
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
			<div className="catalog-grid">
				{guides.map(([title, text, href]) => (
					<Panel key={title} title={title!}>
						<p>{text}</p>
						<a href={href}>Apri {title}</a>
					</Panel>
				))}
			</div>
			<Panel title="Sincronizzazione">
				<p>
					Web e iPhone devono usare gli stessi dati e contratti. In questa versione di sviluppo sono presenti soltanto dati di prova; il
					sito online non cambia.
				</p>
			</Panel>
		</main>
	);
}
