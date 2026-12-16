# LifeOS 110

Decisioni del 16 dicembre 2026, SCOPE-110-20261216. Piano di lavoro, senza attestazione di implementazione.

## Funzioni approvate

- **2.2 Cronologia delle modifiche.** Annullamento dell’ultima operazione, cestino per 30 giorni, confronto prima/dopo per le spese e recupero dei singoli elementi.
- **2.3 Finanza.** Aprire il dettaglio di ogni importo del budget fino ai movimenti. Esportare da data a data, simulare una spesa prima di salvarla, mostrare il calendario delle rate future, controllare le incongruenze, correggere le soglie e usare valori reali nelle anteprime. Verificare anche la ripartizione tra mesi, gli arrotondamenti e i fondi interrotti.
- **2.4 Statistiche incrociate.** Turni con alimentazione, spese e passi, allenamenti con calorie, peso con alimentazione, giorni liberi e lavorativi con spese. Periodi personalizzabili e confronto tra mesi. Rimandato il confronto abitudini e turni.

## Indicazioni da progettare

- **Abitudini.** Cambio giornata proposto alle 05:00, alle 07:00 dopo Notte. Interpretazione da verificare con esempi: per la notte lunedì 22–martedì 06 la spunta di martedì alle 06:59 vale per lunedì, alle 07:00 per martedì. Il turno da consultare è quello iniziato ieri. Oggi DashboardScreen e TasksScreen inviano CivilDate.day(). Allineare visualizzazione, spunte, serie, notifiche e sito. Conservare il giorno della spunta durante la sincronizzazione offline. Provare cambio mese, ora legale e notti consecutive. Nessuno spostamento delle altre date.
- **Errori in tutta l’app.** Distinguere modifiche locali in attesa, errori definitivi e risposte mancanti. Mantenere i dati inseriti, verificare l’esito prima di ripetere una scrittura, indicare un’azione utile e tenere i dati sensibili fuori dai log. Provare rete interrotta dopo il salvataggio, sessione scaduta, permessi negati e chiusura dell’app.
- **Dashboard.** Ridurre l’ingombro di Peso, Alimento e Nuova spesa. Studiare il linguaggio visivo procedurale di Wrapped per le schede. Nessun layout sostitutivo ancora approvato. Preservare accessibilità e colori dei turni.

## Decisioni aperte

- **2.1** Ricerca universale da valutare. **2.5** Diario automatico escluso dal piano. **2.6** Pasti salvati rifiutati.
- **2.7** Richiesto confronto con il backup manuale. BACKUP-PRIVATE-14 resta valido. Prima di attivare copie automatiche definire destinazione privata, copertura locale e server, gestione delle chiavi, conservazione e prova di ripristino. Nessun backup in GitHub.
- La revisione dell’architettura locale rimane in valutazione. Misurare i tempi prima di scegliere se migrare i dati.
