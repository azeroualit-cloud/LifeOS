# LifeOS 110

Decisioni del 16 dicembre 2026, SCOPE-110-20261216. Piano di lavoro, senza attestazione di implementazione.

## Funzioni approvate

- **Sincronizzazione locale.** Aprire le schermate con i dati già presenti sull’iPhone e aggiornarli dal server senza bloccare la consultazione. Conservare le modifiche in attesa anche dopo la chiusura dell’app. Alla riconnessione verificare l’esito degli invii ed evitare duplicati e sovrascritture delle modifiche fatte dal sito. Misurare i tempi di apertura e cambio mese prima e dopo, con rete lenta e in modalità aereo. La scelta del database resta tecnica.
- **2.2 Cronologia delle modifiche.** Annullamento dell’ultima operazione, cestino per 30 giorni, confronto prima/dopo per le spese e recupero dei singoli elementi.
- **2.3 Finanza.** Aprire il dettaglio di ogni importo del budget fino ai movimenti. Esportare da data a data, simulare una spesa prima di salvarla, mostrare il calendario delle rate future, controllare le incongruenze, correggere le soglie e usare valori reali nelle anteprime. Verificare anche la ripartizione tra mesi, gli arrotondamenti e i fondi interrotti.
- **2.4 Statistiche incrociate.** Turni con alimentazione, spese e passi, allenamenti con calorie, peso con alimentazione, giorni liberi e lavorativi con spese. Periodi personalizzabili e confronto tra mesi. Rimandato il confronto abitudini e turni.

## Indicazioni da progettare

- **Abitudini.** Cambio giornata proposto alle 05:00, alle 07:00 dopo Notte. Interpretazione da verificare con esempi: per la notte lunedì 22–martedì 06 la spunta di martedì alle 06:59 vale per lunedì, alle 07:00 per martedì. Il turno da consultare è quello iniziato ieri. Oggi DashboardScreen e TasksScreen inviano CivilDate.day(). Allineare visualizzazione, spunte, serie, notifiche e sito. Conservare il giorno della spunta durante la sincronizzazione offline. Provare cambio mese, ora legale e notti consecutive. Nessuno spostamento delle altre date.
- **Errori in tutta l’app.** Distinguere modifiche locali in attesa, errori definitivi e risposte mancanti. Mantenere i dati inseriti, verificare l’esito prima di ripetere una scrittura, indicare un’azione utile e tenere i dati sensibili fuori dai log. Provare rete interrotta dopo il salvataggio, sessione scaduta, permessi negati e chiusura dell’app.
- **Dashboard.** Ridurre l’ingombro di Peso, Alimento e Nuova spesa. Studiare il linguaggio visivo procedurale di Wrapped per le schede. Variante A approvata il 17 dicembre. Pulsanti nelle schede e riga compatta per il peso. Preservare accessibilità e colori dei turni.

## Decisioni aperte ed esclusioni

- **2.1** Ricerca universale da valutare. **2.5** Diario automatico escluso dal piano. **2.6** Pasti salvati rifiutati.
- **2.7** Backup automatico escluso dalla 110. Restano l’esportazione manuale, la cronologia e il cestino approvati al punto 2.2. Resta valida la riservatezza prevista da BACKUP-PRIVATE-14.

## Precisazione del 18 dicembre 2026

18 dicembre 2026 - DAILY-CLARIFICATION-1218. Entrambi i riepiloghi confermati. Nel sorgente dopo la 110 sono opzionali e spenti inizialmente. Dopo mezzanotte la chiusura del giorno precedente omette le abitudini, le spunte usano ancora la data civile. Orari da definire, statistiche rinviate. docs/previews/attivita-111.html solo proposta con dati di esempio. Nessuna modifica applicativa. La voce 2.5 non esclude i popup interattivi.
