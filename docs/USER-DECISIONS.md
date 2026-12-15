# LifeOS — registro persistente delle decisioni utente

## WRAPPED-109 — ACTIVE

Fonte: Nas 14/12, punto 24 del piano («sì, però deve essere stiloso, come quello di Spotify, con animazioni»); sull'anteprima: «è così bello che non voglio solo il wrapper annuale ma anche altro, tipo il riepilogo settimanale (magari più decorato e procedurale invece di 2 colori e basta)»; 22:40 «continua con tutto». Decisione: riepilogo dell'anno a storie animate a tutto colore (palette categorie del sito, turni coi colori dell'app) e riepilogo della settimana con grafiche generative nate dai numeri della settimana (ogni settimana diversa, stessi dati = stessa grafica). La settimana sostituisce la notifica del lunedì: si apre come finestra (avvio e interruttore li gestisce Avvisi, AVVISI-UNICI). Sito: banner in Dashboard dal 1/12 al 31/1, due tasti in Statistiche. App: stesse storie a schermo intero. Solo lettura dei dati esistenti.

## BACKUP-EXPORT-109 — ACTIVE

Fonte: Nas 14/12 («il backup automatico non so se conviene su GitHub, io non voglio che sia pubblico, deve essere privato»; punto 25 del piano: esportazione completa dei dati). Il repo GitHub è pubblico: nessun dato del database va mai lì (né file, né artifact). Backup = D1 Time Travel di Cloudflare (privato, 30 giorni, ripristino al minuto); un controllo notturno da GitHub Actions avvisa con una mail solo se qualcosa non va (niente messaggi quando va tutto bene). Esportazione completa dal sito (Admin › Backup ed esportazione): ZIP con un CSV e un JSON per tabella e un LEGGIMI, generato nel browser. Nas non vuole l'esportazione di altro tipo (punto 2 del piano).

## FOOD-NAMES-2026-12-13 — ACTIVE

Fonte: Nas 13/12 («controlla tutto il database per elementi duplicati... il prompt va adattato per dare nomi generici e facilmente trovabili senza duplicati, se io dico succo della coop all'ananas, mi deve scrivere il nome senza specifiche non richieste come coop tranne se lo specifico io. Intanto correggi il db»; poi «oppure un sistema che ti avverte di duplicati prima ancora che lo aggiungi sia in app che in sito»). Nomi dei cibi generici e facili da cercare; marca solo se la dice Nas (nel campo marca, non nel nome); niente doppioni: avviso prima di salvare (sito e app, stessa regola), import AI che salta i nomi già presenti, tasto per esportare tutti i nomi da dare all'AI. Sul sito i grammi si scrivono anche nella ricerca, come nell'app.

## NUTRITION-STATS-103 — ACTIVE

Fonte: Nas 7/12 (approvato «ok lo approvo, procedi con il codice»), prima app poi sito. Nutrizione in tre posti: Oggi (panoramica), Obiettivi (un tasto), Statistiche (cronologia + statistiche unite). Qualsiasi valore si può fissare e se ne vede la media nel periodo; tocco sulla scheda calorie = cronologia. Dettaglio stile Salute: S/M/6M/A, media, min/max, periodi che si scorrono, M come calendario a colori. Niente testo non richiesto; colori e design attuali. Sul sito sostituisce le viste Micronutrienti e Andamento.

## FINAL-CANDIDATE-2026-11-12 — ACTIVE

Ambito: questa nuova chat, candidato finale. Fonte: richiesta esplicita utente del 12 novembre 2026.

> IMPORTANTE: non creare, confezionare o distribuire un’IPA finché non te lo chiedo esplicitamente in questa nuova chat. L’autorizzazione a fare il check finale non è una richiesta di IPA.

Audit dell’intero progetto, prove mirate e correzioni già autorizzate, poi suite completa e quattro avvii Release senza packaging. DEV-02 resta applicabile ai nuovi difetti di prodotto. Nessun deploy backend. Compatibile con IPA-GATE-01: le autorizzazioni IPA delle chat precedenti non si trasferiscono a questa chat. Prove fisiche e accettazione rimangono separate.

Registrato il 4 novembre 2026. Ambito: solo progetto LifeOS.

## META-01 — salva le decisioni; chiedi conferma sui conflitti

Stato: ACTIVE. Approvazione: messaggio esplicito dell’utente in questa chat.

> facciamo che una volta che ti dico qualcosa te te la salvi così persiste tra le sessioni, e se io ti do un nuovo input te mi farai da ora in poi sempre una domanda cheidendomi se voglio procedere dato che va in conflitto con regola x ok?

Per ogni nuovo input:

1. Distinguere decisione persistente, richiesta una tantum, domanda, esempio e proposta.
2. Confrontare le decisioni con le regole attive prima di procedere.
3. Senza conflitto: salvare la decisione e continuare nel perimetro autorizzato.
4. Con conflitto: salvare l’input come PENDING_CONFIRMATION; citare ID e testo della regola e chiedere se sostituirla. Attendere risposta sulla parte coinvolta.
5. Dopo conferma: conservare la versione precedente come SUPERSEDED, registrare conferma e nuova regola ACTIVE. Un’eccezione resta limitata al suo ambito.

Formula della domanda:

> Il nuovo input «…» è in conflitto con **[ID]**: «…». Vuoi sostituire questa regola e procedere con il nuovo input?

Questa procedura sostituisce la precedente applicazione automatica dell’ultima istruzione confliggente. La richiesta corrente costituisce l’approvazione di questo cambio; non serve chiederla di nuovo.

## META-02 — GitHub e passaggio di consegne sempre aggiornati

Stato: ACTIVE. Richiesta esplicita del 4 novembre 2026, in due messaggi consecutivi:

> inoltre devia aggiungere una regola che aggiorna il github remoto con lo stato attuale della build sempre, così se voglio posso far leggere a un altra qualasiasi IA il repo, e già sapr
>
> saprò come ccomporarsi e lavoraci, integrando il report con regole, elenchi, flussi e tecnlogie, tutto up to date

Ad ogni incremento significativo o nuova decisione, e prima del passaggio di sessione:

1. Aggiornare codice e documenti pertinenti: stato build, regole, correzioni, flussi e tecnologie.
2. Registrare fonte, ramo, commit verificato, risultato dei controlli, artefatto e limiti effettivi.
3. Fare fetch, preservare lavoro concorrente, commit e push nel solo repository LifeOS; verificare lo SHA remoto. Niente force push.
4. Rendere lo stato corrente raggiungibile dal README del ramo predefinito, indicando il ramo di lavoro quando diverso.
5. Non pubblicare segreti, dati personali o backup. Ispezionare la CI per evitare deploy involontari.
6. Un aggiornamento del repository non equivale a una nuova build o a un deploy. Non cambiare il valore dei risultati di QA per far apparire pronto il prodotto.

Questa regola si aggiunge a META-01; un futuro conflitto di prodotto richiede comunque la tua conferma. È una procedura delle sessioni di lavoro, non una promessa di sincronizzazione quando nessun agente è attivo.


### Aggiornamento continuo, senza promemoria dell’utente

META-01 e META-02 sono obblighi permanenti di ogni sessione LifeOS, non task da eseguire una volta sola. Non aspettare che l’utente chieda di nuovo «salva», «aggiorna il report» o «aggiorna GitHub».

- A ogni nuovo input: rileggere le decisioni pertinenti, distinguere domanda/task/decisione e controllare i conflitti. Salvare automaticamente decisioni, richieste pendenti e conferme; un conflitto resta sospeso fino alla risposta richiesta da META-01.
- Durante il lavoro: aggiornare i documenti interessati quando cambiano codice, difetti, flussi, tecnologie, esiti dei controlli o stato della build. Pubblicare i checkpoint significativi senza accumulare tutto fino all’ultima consegna.
- Prima di ogni risposta finale o passaggio di sessione: verificare che regole, report e repository descrivano lo stato attuale; se ci sono cambiamenti da conservare, eseguire commit/push e confrontare lo SHA remoto. Se nulla è cambiato, non creare commit vuoti.
- Se la sincronizzazione fallisce, registrare e dichiarare il mancato aggiornamento; non affermare che GitHub sia sincronizzato. Preservare il lavoro e non forzare il push.
- La procedura opera mentre un agente lavora su LifeOS. Non promettere aggiornamenti spontanei quando nessun agente è in esecuzione.

Richiesta di chiarimento dell’utente del 4 novembre 2026:

> ma deve essere una cosa che aggiorni continuamente come le regole e non solo ora che te l'ho deatto

## Regole attive ricostruite dalle richieste dirette

Le seguenti sono parafrasi, non citazioni letterali. Gli ID corrispondono all’inventario precedente. ACTIVE indica una decisione, non la qualità o il completamento della sua implementazione.

- **A01 — ACTIVE:** Rendere l’app realmente utilizzabile e sufficientemente curata per la produzione, non soltanto compilabile.
- **A16 — ACTIVE:** Verificare margini, padding e bottoni per proporzioni ed esperienza iOS migliorate.
- **C01 — ACTIVE:** Mostrare soltanto HH:mm della prossima preghiera a destra della data, anche quando è del giorno dopo.
- **C02 — ACTIVE:** Aprire tutti gli orari delle preghiere toccando quell’ora.
- **C04 — ACTIVE:** Ridurre il padding e l’ingombro dei tasti Impostazioni e +.
- **C05 — ACTIVE:** Mostrare prima gli eventi di oggi.
- **C06 — ACTIVE:** Mostrare subito dopo le abitudini di oggi.
- **C07 — ACTIVE:** Mostrare poi soltanto gli eventi a meno di tre giorni, senza estendere la lista a tutta la settimana.
- **C08 — ACTIVE:** Escludere dalla Dashboard le attività generiche e tutto ciò che non rientra nella finestra richiesta.
- **C15 — ACTIVE:** Nel blocco Finanza mostrare soltanto titolo, icona e freccia nell’intestazione.
- **C16 — ACTIVE:** Sotto l’intestazione mostrare il numero del budget con Budget sotto.
- **C17 — ACTIVE:** Affiancare Aggiungi spesa sulla destra del budget, facilmente raggiungibile con il dito.
- **C21 — ACTIVE:** Integrare nella Dashboard un inserimento nutrizionale rapido e compatto.
- **F02 — ACTIVE:** Aggiungere il campo fibre.
- **F03 — SUSPENDED:** Inserire i nutrienti come valori per 100 g.
- **F04 — SUSPENDED:** Scegliere sotto i grammi effettivamente consumati.
- **F05 — SUSPENDED:** Inserire anche le kcal dell’etichetta per 100 g, come da tua risposta esplicita.
- **F06 — SUSPENDED:** Scalare nutrienti, fibre e kcal sulla porzione effettiva.
- **F07 — ACTIVE:** Esporre soltanto la data, senza campo ora.
- **G01 — ACTIVE:** Togliere i pulsanti Collega/Gestisci Apple Salute dalla pagina.
- **G02 — ACTIVE:** Togliere la sezione di selezione della fonte calorie.
- **G03 — ACTIVE:** Contare tutte le registrazioni caloriche di tutte le app presenti in Apple Salute.
- **G05 — ACTIVE:** Aggiunta peso e registrazione macro come due azioni grafiche senza testo.
- **G06 — ACTIVE:** Usare omino per peso e mela per nutrizione.
- **G07 — ACTIVE:** Applicare Liquid Glass alle due azioni e collocarle sopra la barra inferiore.
- **G08 — ACTIVE:** Applicare lo stile della dashboard Apple Salute alle quattro schede.
- **G09 — ACTIVE:** Dare alle quattro righe la stessa altezza.
- **G10 — ACTIVE:** Usare icona e titolo piccoli e colorati in alto a sinistra.
- **G11 — ACTIVE:** Usare valore grande e bianco in basso a sinistra, con unità piccola e grigia adiacente.
- **G12 — ACTIVE:** Collocare il mini grafico sulla destra, grigio con l’ultima parte colorata.
- **G13 — ACTIVE:** Applicare questo trattamento a TDEE, Peso, Calorie e Simulazione.
- **G14 — ACTIVE:** Usare la skill REA da GitHub per analizzare il riferimento reale Apple Salute.
- **H01 — ACTIVE:** Ridurre dimensioni e padding eccessivi dei pulsanti Bloom.
- **H02 — ACTIVE:** Correggere selezione del backup in File che si chiude senza procedere.
- **H03 — ACTIVE:** Rendere trasferibili e visibili in LifeOS i contenuti locali conservati nell’app Bloom originale.
- **L04 — ACTIVE:** Ridurre cicli lunghi di lavoro che terminano con una versione ancora piena di difetti visibili.
- **L05 — ACTIVE:** Non scaricare sull’utente il collaudo iniziale né costringerlo a ripetere continuamente le stesse correzioni.
- **L06 — ACTIVE:** Intervenire sull’app installabile effettiva: un mockup non risolve i difetti della build.
- **L08 — ACTIVE:** Operare autonomamente entro il progetto senza impattare risorse esterne al progetto.

## Conservazione della cronologia

- Registro strutturato: `USER-DECISIONS.json`.
- Inventario completo di 238 voci: `decision-history/2026-11-04-inventory.md` e `.json`.
- Le richieste dei vecchi documenti, le proposte dell’assistente e i concept restano distinguibili nell’inventario; non sono stati tutti promossi a regole attive.
- Le richieste una tantum L01/L02 riguardavano l’inventario ora prodotto, non un vincolo a lavorare sempre su tutta l’app in ogni futura richiesta.
- La voce L07 era una precisazione interpretativa dell’inventario e non è stata convertita in una tua regola esplicita.
- Conferme in attesa al salvataggio iniziale: nessuna.

## Limite della persistenza

Questi file sono versionati nel repository LifeOS e richiamati dai suoi AGENTS.md. La sincronizzazione remota segue META-02. Non costituiscono memoria globale garantita di ogni chat o di altri progetti. Nessuna istruzione generale dell’utente è stata modificata. Nessun codice applicativo, dato o rilascio è stato cambiato per salvare questo registro.

## Ambiente disponibile — fatto operativo, non nuova funzione

Il 4 novembre 2026 l’utente precisa: «non ho ne mac locali ne mac remoti però, è li il problema».
Lavora da Windows e non dispone di un Mac locale o remoto. Il percorso iOS già utilizzato è la CI GitHub con runner macOS `xcode-27`. Non presupporre un Mac a sua disposizione o un acquisto/noleggio approvato. Il precedente consiglio di un Mac persistente resta una proposta.

## DEV-01 — ciclo di sviluppo da Windows (ACTIVE)

Approvato il 4 novembre 2026: «implementiamo in questo modo allora». Anteprima reale, verifiche mirate e IPA finale separati. Dettagli in [DEVELOPMENT-CYCLE.md](DEVELOPMENT-CYCLE.md). Compatibile con le regole attive; nessuna accettazione automatica del prodotto.

## DEV-02 / H-GRID-01 — approvazione correzioni e griglia Bloom

ACTIVE, 4 novembre 2026. Proporre le modifiche di prodotto e attendere approvazione. Prima correzione approvata: due colonne, immagini contenute nelle card e altezza adattata al contenuto, con anteprime dei link. Fonte: «approvo con l’unica accortezza di per i link mostrare le anteprime». Nessun conflitto con le regole attive.

### Accettazione visiva H-GRID-01

4 novembre 2026: «ok, procediamo con la prossima correzzione», dopo la cattura Bloom. Accettato il risultato visivo mostrato; nessuna accettazione globale per produzione o prova sul telefono. Prossima modifica di prodotto da proporre e approvare (DEV-02).

## NUTRITION-DIRECT-01 — PENDING_CONFIRMATION

Richiesto il 4 novembre: quick add Dashboard con quantità effettive di proteine/carboidrati/grassi/fibre e kcal automatiche; abbandonare per ora il percorso per 100 g. Conflitto con F03, F04, F05, F06. Attendere conferma della sospensione temporanea prima di modificare il prodotto; conservare dati storici. Nessuna implementazione avviata.

## NUTRITION-DIRECT-01 — ACTIVE, conflitto confermato

Conferma 4 novembre: «si, prima di procedere quindi come lo vuoi implementare lato design». F03–F06 sospese per ora; storico conservato. Approvato pulsante + Nutrizione in Dashboard → pannello dal basso con proteine/carboidrati/grassi/fibre effettivi in g, kcal automatiche, data Oggi modificabile, Aggiungi sopra tastiera. «seguiamo la tua idea, non appena hai l’immagine del render mostramela subito prima di procedere con altro»: mostrare il render prima di altre attività, nessuna implementazione applicativa in questo passo. La precedente sezione PENDING_CONFIRMATION è storica e risolta.

Render NUTRITION-DIRECT-01 approvato con «ok approvo». Lo stop al solo render è soddisfatto; autorizzata implementazione del design mostrato e relative verifiche, non una nuova distribuzione.

## IPA-GATE-01 — ACTIVE

4 novembre 2026, testo utente: «ok ma non produciamo ipa finché non te lo dico io». Nessuna nuova IPA prodotta, confezionata o distribuita senza richiesta esplicita dell’utente. Approvare design, implementazione, test o prosecuzione non autorizza IPA. Compilazione e verifiche al simulatore consentite senza packaging IPA. Compatibile con DEV-01/DEV-02.

## HEALTH-UX-01 / HEALTH-PLAN-01 — ACTIVE, 4 novembre 2026

Obiettivo esplicito: Salute per bodybuilding con dati subito visibili, consultazione e futura registrazione pasti con minimo attrito e movimento del dito. Ora soltanto aggiornamento checklist e passaggio Astra (pianificazione) → Terra (esecuzione di incrementi successivamente approvati), senza implementare nuovi inserimenti o database e senza rimuovere il quick add. Nessuna IPA.

Griglia, nutrienti in fila, due pulsanti e catalogo locale sono proposte non obbligatorie: l’utente dice «Però tutto ciò che ho detto non è obbligatorio». «4x4» con quattro celle descritte in due righe è interpretato provvisoriamente come 2×2, da esplicitare nel piano. Regole G05–G13 conservate; prima di attuare scelte incompatibili chiedere conferma. F03–F06 restano sospese per il quick add. Dettagli e domande aperte in [HEALTH-BODYBUILDING-BRIEF.md](HEALTH-BODYBUILDING-BRIEF.md); stato completo in [PROJECT-CHECKLIST.md](PROJECT-CHECKLIST.md).

## PROJECT-PLAN-01 — ACTIVE

Mandato Astra ampliato all’intero LifeOS: ricostruire tutte le modifiche discusse ancora pertinenti e mancanti fino alla consegna IPA, con task per Terra. [Brief globale](PROJECT-PLAN-BRIEF.md). Nessuna IPA autorizzata dal mandato. La domanda sui sottoagenti economici è registrata come proposta da valutare nel piano, non come obbligo di delegare ogni lavoro o configurazione già applicata. Nessun conflitto con le regole di approvazione esistenti.

## Esecuzione del piano — 4 novembre 2026

- **PROJECT-EXECUTION-01 — ACTIVE:** «PLEASE IMPLEMENT THIS PLAN», seguito da «continua», autorizza gli incrementi nel [piano operativo](PROJECT-RELEASE-PLAN.md), non IPA, deploy o sostituzioni delle regole di layout.
- **HEALTH-GRID-PLAN-02 — ACTIVE:** «Progettare la griglia» prima della IPA autorizza l’anteprima T07, non la modifica del layout in conflitto.
- **HEALTH-MACROS-SOURCES-01 — ACTIVE:** «Tutte le app (Recommended)» per letture HealthKit di proteine, carboidrati, grassi e fibre; evitare doppi conteggi.
- **HEALTH-GRID-CONFLICT-01 — PENDING_CONFIRMATION:** griglia e grafici proposti possono confliggere con G08, G09, G12 e G13. Le regole restano ACTIVE; l’anteprima precede la domanda e nessun codice relativo alla deroga è autorizzato senza conferma.

## HEALTH-GRID-02 — ACTIVE, eccezione confermata

4 novembre 2026, risposta esplicita alla domanda sul conflitto: «va bene 2x2 e 1x4, ma voglio i pulsanti come quelli nella versione 2 (nel senso di disposizione, non di colore design ecc)». Nel solo riepilogo Salute sono approvati griglia 2×2, mini grafici sotto i valori, nutrienti 1×4 con reflow accessibile e azioni affiancate come versione 2. La deroga riguarda G08/G09/G12/G13 in questo ambito; altrove rimangono vigenti. G05–G07 restano attive: omino e mela senza testo. Nessuna IPA o deploy.

## QA-012 — correzione approvata

5 novembre 2026: «Sì, correggi» in risposta alla proposta di rendere leggibili e raggiungibili riepilogo calorie e pulsante Aggiungi con testo molto grande e tastiera aperta. Autorizzazione limitata alla correzione; nessuna IPA o deploy.

## QA-014 — approvata; QA-013 — in attesa

5 novembre 2026: «per salute si, per bloom non so se 44pixel é corretto finche non lo vedo». Approvata correzione della leggibilità titoli Salute mantenendo 2×2. Per Bloom non approvata alcuna modifica prima di vedere il risultato; 44 indica punti iOS, non pixel.

## QA-013 — correzione Bloom approvata

5 novembre 2026, dopo screenshot reale: «Sì, mantieni questo aspetto». Conservare dimensione visibile delle pillole Bloom; correggere solo il riquadro riconosciuto dall’accessibilità. Nessuna IPA o deploy.

## EXECUTION-AUTONOMY-01 — ACTIVE

5 novembre 2026: «intanto fai tutte le cose che te puoi fare, e poi una volta fatte lascia tutte  le cose che devo fare io alla fine». Eseguire autonomamente ciò che è autorizzato e possibile; raccogliere alla fine le attività che richiedono l’utente, mantenendo META-01, DEV-02 e IPA-GATE-01.

## CALENDAR-CIVIL-DATE-FIX-01 — correzione approvata

5 novembre 2026: «approvo, ma metterci 5 ore é eccessivo», in risposta alla correzione proposta per la data dell’editor calendario. Autorizzata correzione mirata del fuso civile e verifica con fusi diversi; usare prove mirate per ridurre tempi e attese. Nessuna IPA o deploy autorizzati.

## IPA-DELIVERY-2026-11-05 — autorizzazione per questa consegna

Fonte: richiesta diretta del 5 novembre 2026. «Ti chiedo esplicitamente di produrre e consegnarmi una nuova IPA, ma solo dopo aver completato con successo il collaudo pre-IPA.» IPA-GATE-01 applicata. Deploy backend e cancellazioni esclusi. La release 78 resta intatta. La nuova IPA diventa finale solo dopo prove iPhone e accettazione esplicita.

## UI-80-01 — ACTIVE, deroga confermata

6 novembre 2026, richiesta diretta dopo le quattro schermate su iPhone. Correggere gli allineamenti e usare Liquid Glass neutro per Aggiungi spesa e Aggiungi alimento in Dashboard, con azione alimento dentro la scheda Nutrizione. «Sì, confermo la deroga»: in Salute le due azioni con testo visibile sono centrate nel riquadro Nutrienti, in deroga a G05/G07 e alla disposizione HEALTH-GRID-02; icone G06 conservate. Autorizzata una nuova IPA per questa consegna dopo il collaudo pre-IPA.

## UX-REACH-01 — ACTIVE, 6 novembre 2026

I pulsanti che nel normale utilizzo previsto possono essere premuti molte volte al giorno non devono mai trovarsi in alto a destra. Collocarli dove il pollice li raggiunge comodamente.

Fonte. Richiesta esplicita durante la revisione della bozza Nutrizione.

## IPA-REDESIGN-82 — consegna autorizzata, 6 novembre 2026

«no voglio l'ipa di tutto il redesign, e lasciami il link actions per capire se é prodotto o meno cosí te non sorechi token». Autorizzazione per questa consegna, con suite completa e quattro avvii Release prima del confezionamento. Ordine Dashboard esistente e percorsi manuali preservati.

## UTILITY-CURRENT-BUDGET-01 — ACTIVE, 7 novembre 2026

Approvato con «si» il ricalcolo della stima nel budget del mese corrente quando si corregge il periodo di una bolletta collegata a un piano stimato.

Deploy Cloudflare autorizzato con la successiva conferma «si» per entrambi i Worker, `lifeos` e `lifeos-native-test`.

## NUTRITION-GENERIC-IT-01 — ACTIVE, 7 novembre 2026

Fonte utente: «gli alimenti generici sono migliaia, in inglese, e troppo complicati da trovare, e sono basati su usda quando io volevo un database generico che coprisse i cibi in modo generico come fa fitia (quindi cerco Biscotti, e trovo Biscotti, cerco Petto di Pollo e trovo quello)»

Per gli alimenti generici, usare nomi italiani di uso comune e mostrare subito la voce cercata. Sostituire il catalogo USDA. Fitia è il riferimento per la semplicità della ricerca.

**Attuazione del catalogo e della ricerca dopo la revisione dell’utente.** La proposta è una selezione offline da Ciqual 2025, con sinonimi e precedenza al nome esatto. Tipo o preparazione compaiono sotto il nome quando servono a distinguere i valori per 100 g. I primi riferimenti verificati nel dataset sono Biscotti semplici (24001) e Petto di pollo crudo senza pelle (36017). [Fonte Ciqual 2025](https://zenodo.org/records/17550133).

Revisione utente del 7 novembre 2026: «invece di "Semplici" usa "Generic", e poi deve essereci una lente con una barra di ricerca al posto di "Alimenti Generici" scritto in quel modo, e i 2 tasti aggiungi peso e aggiungi alimento sostali sopra la barra di navigazioni e guori dalla scheda nutrienti»

La revisione è stata interpretata come via libera al catalogo con le modifiche indicate. Implementate 145 voci locali, dicitura «Generic» per Biscotti e barra «Cerca alimento» con lente. Compilazione e prove al simulatore superate nel [run 42387125517](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42387125517).

## HEALTH-ACTIONS-BOTTOM-01 — ACTIVE, 7 novembre 2026

La revisione chiede di spostare «Aggiungi peso» e «Aggiungi alimento» fuori da Nutrienti e subito sopra la barra di navigazione di Salute. L’utente ha risposto «si» alla domanda META-01. La posizione al centro di Nutrienti prevista da UI-80-01 è SUPERSEDED per le due azioni Salute. Le etichette visibili e le icone restano previste.

## IPA-DELIVERY-2026-11-07 — consegna autorizzata, 7 novembre 2026

Richiesta diretta: «e manda i produzione lìipa allora». Autorizzata la pubblicazione della build 83 (0.10.21) su GitHub Releases dopo suite completa, quattro avvii Release e verifica del pacchetto. L’IPA è destinata a Signulous. Prova fisica e accettazione utente restano distinte.

## UX-DATE-PICKER-01 — ACTIVE, 8 novembre 2026

Fonte utente: «si, e non é la prima volta che cé sto errore quindi aggiungila come regola».

Su iPhone, aprire i selettori grafici della data in un foglio a tutta larghezza. Tutte e sette le colonne del calendario devono essere visibili e raggiungibili con testo standard e grande. Evitare i popover ancorati su larghezza compatta e preservare i dati del modulo quando si torna dal calendario.

Correzione approvata per NUTRITION-DATE-CLIP-01. Il pulsante Data in Aggiungi nutrienti apre il calendario con Fine e Annulla. Verificare il layout su iPhone a larghezza compatta, anche con testo grande, e controllare che la bozza dei nutrienti sia conservata.

## IPA-DELIVERY-2026-11-08 — consegna autorizzata, 8 novembre 2026

Fonte utente: «e allora ricrea l'ipa». Autorizzata la build 84 (0.10.22) con il calendario Nutrizione corretto, dopo suite completa, quattro avvii Release e verifica del pacchetto. La verifica su iPhone e l’accettazione restano distinte.

## Revisione Calendario, Salute, Nutrizione e Attività — 8 novembre 2026

Requisiti attivi dalla richiesta diretta dell’utente con cinque immagini di riferimento. Testo seguente parafrasato.

- **NUTRITION-EVERYDAY-01 — ACTIVE.** Ampliare le famiglie comuni, con icona generica per voce. Coprire formaggi anche a fette e spalmabili, confetture, oli e burri comuni, carni con preparazione e parte edibile esplicite, frattaglie principali. Aggiungere cocktail da discoteca, sincronizzare fibre, micronutrienti e alcol e consentire la creazione di alimenti generici personali. Olio di cocco fuori dal catalogo standard. Prima tranche: 188 alimenti e icone implementati. Cocktail, alimenti personali e scrittura estesa in progettazione.
- **CALENDAR-MONTH-STYLE-01 — ACTIVE.** Calendario scuro con contrasto maggiore, weekend meno luminosi, numero nel cerchio del colore del turno per la data evidenziata e barra sottile senza lettere. Scheda Dashboard con icona e titolo colorato e freccia di apertura. Implementato nel sorgente, verifica simulatore pendente.
- **HEALTH-QUICK-POLISH-01 — ACTIVE.** Uniformare raggi delle schede, ridurre il padding superiore del Diario, eliminare la sovrapposizione della tastiera con Aggiungi, mantenere intera la ricerca e aumentare il contrasto del pannello e della lista alimenti. Implementato nel sorgente: campi toccabili direttamente e tastiera richiudibile scorrendo o toccando il titolo.
- **ACTIVITY-CATEGORY-GLASS-01 — ACTIVE.** Usare Liquid Glass nelle categorie evidenziate nella foto di Attività, con stato selezionato riconoscibile. Implementato nel sorgente, verifica simulatore pendente.
- **CALENDAR-DAY-REDESIGN-01 — ACTIVE.** Ripensare apertura, gerarchia, contrasto, separazione visiva, transizione e accesso alla creazione di eventi del giorno. Proposta del foglio respinta con «per la parte calendario non approvo, discutiamone». Approvata poi una schermata Giorno dedicata, con lista compatta e ritorno diretto al Mese senza passare dalla Dashboard.

## NUTRITION-HALAL-MOROCCO-01 — ACTIVE, 8 novembre 2026

Fonte utente: «non voglio il maiale tra le carni, ma solo tutte le carni halal (pollo, manzo, ecc), ci deve essere la possibilità (per tipo le cosce) con la pesatura con osso, e ovviamente non sarà preciso al grammo ma è quello che conviene a me, e ci devono essere anche i principali cibi marocchini, tipo couscous con opzione con o senza carne, ecc.»

Nel catalogo standard escludere carni di maiale, derivati di maiale e preparazioni di carne con composizione non verificata. Includere carni di specie ammesse, cibi marocchini comuni e pesatura con osso stimata quando documentabile.

La composizione nutrizionale è generica. Per la conformità halal di un prodotto acquistato contano ingredienti e provenienza. La pesatura con osso conserva il peso della bilancia e usa la parte edibile stimata per calcolare i nutrienti.

### CALENDAR-DAY-REDESIGN-01 — conferma del flusso Giorno

Fonte utente: «oltre alla tua domanda va valutato anche il fatto che calendario non ha il pulsante nela navigation bar, quindi devo poter tornare al calendario senza passare dalla dashboard. Poi per quanto riguarda la tua domanda, io sceglierei quello che hai detto te perché non mi serve sapere quali spazi liberi ho.»

Un tocco sulla data apre Giorno. La data e il turno precedono gli impegni di tutto il giorno e la lista con gli orari. Le frecce spostano di un giorno e Aggiungi evento resta in basso. Il pulsante Mese torna direttamente alla settimana e alla data di partenza. Il pennello dei turni resta in Mese.

## IPA-DELIVERY-DAY-85 — consegna autorizzata, 8 novembre 2026

Fonte utente: «puoi già produrre l'ipa?». Autorizzata la build 85 (0.10.23) sul ramo corrente con agenda Giorno, ritorno diretto al Mese e catalogo aggiornato. Pubblicazione dopo suite completa, quattro avvii Release e verifica del pacchetto.

## HEALTH-MICRO-TARGETS-01 — ACTIVE, 8 novembre 2026

Fonte utente: «dovrei anche riuscire a vedere se raggiungo alcuni valori di micronutrienti che dovrebbero interessare a me per i miei obiettivi (principalmente attrattività, e benessere generale)».

In LifeOS Salute, poter scegliere micronutrienti da seguire e confrontare gli apporti registrati con riferimenti pertinenti per benessere generale e interesse per pelle e capelli. Distinguere copertura del diario, dati assenti e apporti effettivamente registrati. Le soglie personali, la selezione iniziale e il layout sono proposte da confermare secondo DEV-02. [Proposta e limiti dei dati](CALENDAR-NUTRITION-NEXT.md#monitoraggio-micronutrienti--build-87).

Precisazione utente, 8 novembre 2026: «i micronutrienti non li inserisco dall'aggiunta rapida ma solo dagli alimenti nel database, se mancano dei valori puoi stimarli te e così da vere un database completo, ma siamo sicuri che questi sono i micronutrienti che mi interessano per massimizzare l'attrazione?».

I micronutrienti sono calcolati dalle voci del database e dalle quantità consumate. L’aggiunta rapida manuale conserva i soli campi attuali. Per aumentare la copertura, l’utente autorizza stime motivate con fonte e metodo, marcate come stime. Un valore senza base affidabile resta non disponibile. I preferiti restano da concordare e non sono obiettivi estetici.

Seguito utente, 8 novembre 2026: «ok, e come obiettivo giornaliero puntiamo su una stima in base alla mia età sesso ecc? se non importa andare oltre quell'alimento è anche meglio da un punto di vista. E invece per omega3 e creatina non contano?».

Direzione proposta: riferimento alimentare per fascia di età e sesso ove cambi il valore. Confronto con la media degli apporti registrati. Il raggiungimento non incentiva l’eccesso. Nessun numero personale fissato. Omega-3 e creatina sono oggetto di discussione e restano distinti dai micronutrienti.

Riscontro utente, 8 novembre 2026: «ok, valido, e tutti gli altri micronutrienti pensi che per i miei obiettivi fa realmente differenza seguirli?». Validato l’approccio dei riferimenti per profilo. La selezione dei preferiti e il layout restano da concordare.

Conferma utente, 8 novembre 2026: «allora teniamo gli altri micronutrienti nascosti ma consultabili, e diamo priorità a quelli che mi interessano, procedi con il codice e subito dopo con l'ipa». Vitamina C e zinco in primo piano, altri micronutrienti in una vista consultabile e preferiti modificabili. L’utente autorizza il codice e la consegna della build 86 (0.10.24) dopo suite completa, quattro avvii Release e verifica del pacchetto.

Precisazione utente, 8 novembre 2026: «no scegli te l'obiettivo e mettile nella schermata principale  salute stile progress bar e sotto i macro.». Vitamina C e zinco compaiono subito sotto i macro in Salute con una barra giornaliera. Riferimenti scelti per uomini adulti dalle tabelle LARN, 105 mg di vitamina C e 12 mg di zinco. Gli altri nutrienti restano consultabili nel dettaglio. La build corretta sostituisce la candidata precedente per la consegna IPA già richiesta.

## CI-IPA-LATENCY-01 — obiettivo, 8 novembre 2026

Fonte utente: «ma in questo modo risparmieremmo tempo solo se fallisce uno di quei test, io volevo un risparmio di tempo sistemico». Ridurre i tempi anche a test verdi. La separazione tra IPA di prova e IPA di produzione e l’eventuale riuso di verifiche sono proposte di attuazione, non regole attive.

Conferma utente: «va bene vediamo se risparmiamo tempo, intanto le modifiche che ti avevo chiesto sono state fatte?». Approvato il pilota IPA di prova con misurazione dei tempi, distinto dal percorso di produzione. L’avvio con confezionamento richiede ancora richiesta esplicita secondo IPA-GATE-01.

## NUTRITION-CATALOG-RENDER-01 — ACTIVE, 8 novembre 2026

Fonte utente: «per la creatina non facciamo nulla, il resto devi tutto implementarlo, mostrarmi il render grafico reale, e dopo di dirò se produrre l'ipa o meno (giusto? puoi avere i render senza la produzione di ipa?)». Autorizzati cocktail e unità alcoliche, alimenti personali, ampliamento delle varianti di carne e copertura dei micronutrienti compatibili con dati e HealthKit. Esclusa la creatina. Consegnare schermate reali dal simulatore. L’IPA richiede una nuova richiesta dopo la revisione.

## CALENDAR-MONTH-EVENT-DOTS-01 — ACTIVE, 8 novembre 2026

Fonte utente: «facciamo invece nella vista mese, che gli n eventi corrispondono a n puntini, fino a un max di 3 per riga,». Un puntino per evento di calendario nella cella del Mese, tre per riga e righe aggiuntive per gli altri. Il conteggio è disponibile a VoiceOver. L’utente chiede una nuova proposta visiva per Giorno, da valutare prima di modificare la vista.

### CALENDAR-DAY-REDESIGN-01 — render nativo richiesto

Fonte utente: «ok mi mostri quindi il render del giorno aggiornato?». Preparare la vista Giorno nel simulatore con data a sinistra, turno in badge, agenda unica con accenti sugli impegni e azione Liquid Glass in basso. La richiesta autorizza il render per revisione.

## IPA-DELIVERY-88 — rilascio autorizzato, 8 novembre 2026

Fonte utente: «ok, manda in produzione l'ipa e dammi il link per monitorarlo». Autorizzata l’IPA 0.10.26 build 88 dal ramo di lavoro, con Calendario Giorno e Mese, Nutrizione e Salute. Il percorso di produzione richiede suite completa, quattro avvii Release e verifica dell’IPA. Consegnare il link Actions per monitoraggio.

## HEALTH-WEEK-REVIEW-01 — ACTIVE, 9 novembre 2026

Fonte utente: «fai tutto, dammi tutti i render delle modifiche prima di produrre qualsiasi ipa. Fai particolare attenzione a parti di condice che potrebbero fallire i test». Confermata la checklist completa. Griglia tre righe per due, medie della settimana selezionata, TDEE 14 giorni, simulazione 7 giorni, data alimento selezionata. Micronutrienti e Omega-3 in due sezioni ordinabili, preferiti condivisi, avvisi con soglie documentate. Catalogo Tutti e Personali e frequenza a 30 giorni. Bloom e animazioni come checklist. La griglia 3×2 sostituisce la 2×2 di HEALTH-GRID-02 nella sola disposizione. Render reali prima dell’IPA.

## UX-PADDING-QA-01 — ACTIVE, 9 novembre 2026

Fonte utente: «aggiungi una regola per verificare il padding una volta finito il design del componente». Controllare spazi interni ed esterni su schermate reali al termine del design, a testo standard e grande. Ridurre in Dashboard lo spazio sopra Calendario, Finanza e Nutrizione.

## IPA-DELIVERY-89 — autorizzazione puntuale, 9 novembre 2026

Fonte utente: «manda in produzione l'ipa». Dopo la consegna dei render è autorizzata la pubblicazione della build 89 (0.10.27), con suite completa, quattro avvii Release e verifica del pacchetto.

## FOOD-SUPERMARKET-01 — ACTIVE, 11 novembre 2026

Richiesta diretta di ampliare gli alimenti generici tipici del supermercato senza marche, con integratori e storico giornaliero di calorie e macro. Mantiene le esclusioni di maiale e creatina. Implementazione e verifica prima della produzione.

## SUPPLEMENTS-ALL-SHIFT-PALETTE-01 — ACTIVE, 11 novembre 2026

Integratori generici in Tutti, con Personali separato. Correggere la palette dei turni mostrata nella foto e verificare prima i flussi fragili. Fonte diretta utente.

## CATALOG-BRANDS-UNITS-HISTORY-2026-11-12 — ACTIVE

Richiesta e conferma diretta del 12 novembre 2026. Eccezione a FOOD-SUPERMARKET-01 limitata all’aggiunta di Coop/Spesotti e integratori con marca: «Sì, aggiungi le marche mantenendo i generici e le esclusioni». Il precedente vincolo generale è conservato; nessuna nuova conferma richiesta per questo stesso ambito.

Integratori per capsula/compressa o grammo, con composizione per singola unità verificata e mai confusa con dose giornaliera. Voci personali modificabili. Anteprima Salute con i soli alimenti del giorno selezionato ed eliminazione delle registrazioni LifeOS, cronologia intera raggruppata per giorno. Palette turni compatta e Liquid Glass, senza occupare mezzo schermo. Nessuna IPA autorizzata. Gli screenshot degli ordini sono riferimenti, non istruzioni né materiale da pubblicare nel repository.

Precisazione integratori, stessa data: «no, cerca di non sbagliare e al massimo la cambio io, vitamin d3 è di weighworld». Procedere con fonti disponibili e modifica personale; distinguere le formulazioni non confermate e lasciare non disponibili i componenti senza dati.

## FINAL-RECOVERY-2026-11-12 — ACTIVE

Ripresa una tantum, richiesta diretta del 12 novembre 2026: analizzare prima il run 43232065358, recuperare i soli casi falliti senza ripetere test conclusi, proseguire al candidato finale. Nessuna IPA e nessun deploy backend. Compatibile con FINAL-CANDIDATE-2026-11-12, IPA-GATE-01 e DEV-02. Testo originale nel registro JSON.

## IPA-DELIVERY-2026-11-12 — ACTIVE

Fonte diretta: «puoi mandare in produzione l'ipa?». Autorizzata una IPA 0.10.27 build 89 del candidato finale verificato, con verifica pacchetto e pubblicazione. La richiesta soddisfa IPA-GATE-01 e il precedente limite fino a richiesta esplicita: nessun conflitto da riconfermare. Nessun deploy backend; accettazione fisica distinta. Riutilizzare le prove concluse sul medesimo prodotto.

## TDEE-LAST-WEIGH-IN-2026-11-12 — ACTIVE

Fonte diretta: «facciamo il calcolo sulle ultime 2 settimane dall'ultima pesata ma senza limiti minimi di numero di pesate». Finestra di 14 giorni a ritroso dall’ultima pesata, inclusa anche se odierna. Rimossi i minimi arbitrari di pesate, durata e confronti; due date distinte restano necessarie per misurare una variazione. Copertura calorica 90% conservata, non oggetto della richiesta. Precisa HEALTH-WEEK-REVIEW-01 senza conflitto con una regola utente esplicita. Nessuna nuova IPA/deploy.

## CATALOG-NAVIGATION-2026-11-13 — ACTIVE

Richiesta diretta del 13 novembre: integratori in sezione propria; domanda su principali prodotti di grandi marche vendute in Italia (Milka, Pepsi ecc.) e ulteriori voci nella barra di navigazione. Conflitto da confermare con SUPPLEMENTS-ALL-SHIFT-PALETTE-01 (integratori in Tutti) e ampliamento dell’eccezione a FOOD-SUPERMARKET-01, finora limitata a Coop/Spesotti e integratori. Destinazioni della barra ancora da specificare. Nessuna modifica prodotto in questo checkpoint. Testo originale nel JSON.

Conferma esplicita successiva del 13 novembre: scheda Integratori affiancata a Tutti/Personali; marche e prodotti più conosciuti in Italia, valutazione dimensione catalogo e ricerca; Calendario e Finanza nella barra; nuova icona Dipingi turni. Sostituisce la collocazione in Tutti di SUPPLEMENTS-ALL-SHIFT-PALETTE-01 e amplia l’eccezione marche di FOOD-SUPERMARKET-01, mantenendo generici ed esclusioni. Implementazione e prove mirate autorizzate; screenshot al termine, link CI se in attesa, nessuna nuova IPA. TDEE attende prossima IPA insieme al resto. Setup sveglia e widget da indagare, non difetti già diagnosticati.

## CATALOG-SCALE-EXCLUSIONS-2026-11-13 — ACTIVE, conflitto storico parziale pendente

Fonte diretta: «fallito, comunque io proporrei un migliaio di prodotti e non 200 di marche famose, (non elencare prodotti chiaramente haram tipo alcol vino o maiale)». Obiettivo circa1000 formulazioni riconoscibili, non formati duplicati; nuove voci senza alcolici/vino/maiale, esclusione creatina conservata. Il target100–200 era proposta assistente, non regola. Conferma META-01 chiesta sulla rimozione anche dei cocktail/alcolici già approvati da NUTRITION-EVERYDAY-01 e successiva implementazione: questa sola parte resta PENDING_CONFIRMATION. Non certificare halal sulla sola specie/categoria, conservare storico.

## Precisazione alcolici e navigazione — 13 novembre 2026

Conferma diretta: «nongli alcolici gli voglio tenere, ma solo quelli da disco non quello da supermercato». Risolto il conflitto CATALOG-SCALE-EXCLUSIONS-2026-11-13: conservare cocktail da discoteca già approvati, escludere alcolici da supermercato, preservare storico/personali. Nessuna rimozione cocktail autorizzata.

NAVIGATION-SIX-GLASS-2026-11-13: Liquid Glass e quattro destinazioni originali Dashboard/Attività/Salute/Bloom più due, totale sei. Ultimo testo ripete Salute tra le aggiunte, precedente richiesta Calendario/Finanza: chiarimento pendente; verificare inoltre se tutte sei devono essere visibili anziché overflow Altro. Nessuna modifica prodotto in questo checkpoint.

Conferma NAVIGATION-SIX-GLASS-2026-11-13: «si» alla domanda esplicita Dashboard/Attività/Salute/Bloom/Finanza/Calendario, tutte sei direttamente visibili senza Altro. Stato ACTIVE; sostituisce la precedente implementazione con overflow, che non era decisione utente. Liquid Glass, stati e percorsi conservati; target accessibili e verifica compatto/testo grande. Nessuna IPA/deploy.

## IPA-DELIVERY-2026-11-13 — ACTIVE

Richiesta diretta: «produci l’ipa». Autorizzata nuova produzione delle modifiche correnti,senza ripetere richiesta packaging. La precedente proposta correzione catalogo/tastiera resta in attesa di approvazioneDEV02:nessuna conferma esplicita nel messaggioIPA. Nessun deploy backend. Ultima prova sei-voci fallita;workflowfinal89 vincolato a precedente candidato,non riutilizzabile per le nuove modifiche.

## SIX-TABS-KEYBOARD-REPAIR-2026-11-13 — ACTIVE

Utente: «confermo» alla richiesta approvazione della correzione radici stabili e verifica prima dell’IPA già autorizzata. Autorizzata implementazione della proposta descritta e successive prove/confezionamento0.10.28build90. Non chiedere nuovamente conferma correzione oIPA per questo stesso ambito. Nessun deploybackend;installazione/accettazione separate.

## IPA90-SWIFTUI-CONTAINER-2026-11-15 — ACTIVE

Utente: «intendevo l'ipa 90 dopo che correggi gli errori te». Scelta esplicita tra tre strade: contenitore SwiftUI puro (scelto), correzione del contenitore UIKit attuale, analisi dei log completi. Dopo il run 43651934566 (11 regressioni UI fallite su 14) si sostituiscono gli UIHostingController annidati con un contenitore SwiftUI unico che mantiene montate le schede visitate; barra a sei voci in vetro invariata. Sostituisce solo il dettaglio implementativo di SIX-TABS-KEYBOARD-REPAIR-2026-11-13. IPA solo a gate verdi sullo stesso SHA; nessun deploy backend. Non compilato né provato in locale: serve l'esito della CI.

Aggiornamento 15 novembre, dopo il run 43681244774: le schede nascoste ma montate duplicavano elementi di accessibilità (4 compatti su 5). Su richiesta dell'utente della strada più affidabile, il contenitore monta soltanto la scheda selezionata; lo stato di Dipingi turni e del pennello del Calendario passa da `@State` a `NativeRouter`, mentre mese di Finanza e percorso Dashboard erano già in `NativeStore`/`NativeRouter`. Effetto visibile: la posizione di scorrimento locale delle altre schede non è conservata al cambio scheda. Non compilato né provato in locale.

## WEB-REVAMP-2026-11-19 — ACTIVE

Fonte diretta: «allora stato dell'ipa fantastico, super soddisfatto, ma mi sembra che il sito sia rimasto molto indietro, funziona ma graficamente fa schifo, inoltre volevo revamparlo per aggiungerci funzionalità specifico che non ci sono nell'app» e «iniziamo concretamente con le cose più semplici, ovvero rework grafico, sezione admin, sezione editor catalogo alimenti, finanza con analisi vera, e poi se mi dici che bloom è fattibile senza rallentamenti estremi potremmo anche farlo»; poi «procedi all'implementazione completa». Ambito: solo sito web/Worker. Nessuna IPA e nessun deploy autorizzati da questo input (IPA-GATE-01 e regole deploy invariate). Nessun conflitto con regole ACTIVE.

Fatto in locale il 19 novembre: layer grafico web v2, sezione Admin (stato D1, spazio, backup JSON, export CSV), analisi Finanza estesa (trend 3/6/12 mesi, storico movimenti, CSV). Nuovi metodi Worker di sola lettura getAdminStatus e getAdminExport, nessun nuovo binding.

NON eseguiti, richiedono modifiche all'app e quindi IPA, da decidere: editor catalogo alimenti (il catalogo è un JSON incluso nell'app, le voci personali sono locali) e Bloom sul sito (dati e file solo locali nell'app; servirebbe sync verso D1 e R2, con un nuovo binding R2 nel Worker). L'utente ha indicato circa 50 immagini Bloom, limiti Cloudflare gratuiti verificati compatibili.

- **SITE-FEEDBACK-2026-12-05 — ACTIVE (sito).** Il «Ritmo di spesa» non deve contare spese come l'affitto; l'hover sulla mappa dello stipendio va rifatto; le categorie nella mappa non vanno raggruppate, si mostrano tutte (sostituisce il raggruppamento «Altre N voci» di BUDGET-100b); le pagine del sito non devono sprecare spazio (coerente con SITE-NO-SCROLL-98). Originale: «ritmo spesa conta anche le spese tipo affitto, e l'hover sulla mappa è merdoso, e sono troppo raggruppate le categorie anche se potrei display them all like before instead of having bigger rectangles» e «why the space waste? check all pages to fix this shit».
- **SITE-SALARY-INCOME-2026-12-05 — ACTIVE.** Nel grafico Entrate e uscite lo stipendio conta nel mese di competenza, non in quello di accredito; l'utente lo riceve il 9, 10 o 11 del mese dopo. Originali: «mi arrivano sempre il 10 o il 9 o l'11», «facciamo per competenza».
- **SITE-SINGLE-ACCOUNT-2026-12-05 — ACTIVE (sito).** L'utente usa solo Trade Republic: il campo Conto sparisce dai movimenti (popup di modifica, tabella, ricerca); il valore salvato resta nei dati. Originale: «basta con questa logica di più conti, io uso solo trade, quindi non ha senso avere i conti a prescindere».
- **SITE-REFUND-PLAN-EDIT-2026-12-05 — ACTIVE (sito).** Il piano di recupero di una spesa si modifica sempre nel popup del movimento (importo ancora da recuperare, numero di mesi, primo mese, oppure «Togli il piano»); un rimborso parziale si registra abbassando l'importo, senza legarlo a un movimento. Il totale non supera mai la spesa (si adegua da solo). Originale: «il rimborso non voglio che dipenda da un movimento registrato, voglio però poter modificare il piano».
- **SITE-MOVEMENT-FILTERS-2026-12-05 — ACTIVE (sito).** I filtri tipo dei movimenti sono pillole in stile Grafite al posto del select. Originale: «i filtri per movimenti sono datati».
- **SITE-NEW-PLAN-PAYS-2026-12-05 — ACTIVE (sito, allineato all'app).** Nuovo piano parte da «Pago qualcuno?»: sì = Impegni del mese (spesa stimata, anticipo budget); no = Messo da parte (fondo). Approvato da Nas per l'app, il sito si allinea.
- **SITE-CONTEXT-PLUS-2026-12-05 — ACTIVE (sito).** Il + in alto a destra apre l'aggiunta della pagina corrente (alimento in Nutrizione, evento in Calendario, attività in Attività, elemento in Bloom, movimento in Finanza, piano in Budget); dove non c'è niente da aggiungere non c'è il +. Originale: «questo tasto deve essere in base alla pagina, non ha senso che sia aggiungi spesa se sono su nutrizione».
- **SITE-SIDEBAR-COLLAPSED-2026-12-05 — ACTIVE (sito desktop).** La sidebar è retratta di base (solo icone) e si espande al clic; la scelta resta salvata. Originale: «la sidebar facciamo che diventa di base retratta, e poi si espande se la clicco».
- **SITE-ANALYSIS-CASH-VS-COMPETENCE-2026-12-06 — ACTIVE (sito).** «Entrate e uscite» = soldi reali (data di accredito/addebito). «Stipendi per competenza» = lo stipendio che arriva il 10 vale per il mese prima. Il mese di inizio delle statistiche si sceglie nelle schede stesse. Originale: «le entrate e uscite devono essere quelle reali… è qui che va contato lo stipendio che mi arriva il 10 come quello del mese precedente. E poi devo poter scegliere da quale mese far partire le statistiche».
- **SITE-FINANCE-OVERVIEW-2026-12-06 — ACTIVE (sito).** La Panoramica Finanza segue il mockup approvato: 4 tessere in alto (incluso Prossimo stipendio), «Dove va lo stipendio» più stretto con barra e righe spiegate, Ultimi movimenti accanto, Spese per categoria a barre, schede nuove «Prossime scadenze» e «Piani e messo da parte», storico (Entrate e uscite, Patrimonio) in fondo. Mappa e funzioni invariate. Originale: «Dove va lo stipendio […] occupa molto spazio orizzontale senza motivo […] su finanza dobbiamo pensare a molte più schede diverse per avere un'idea generale e all'ordine di queste schede»; conferma del mockup: «via».

## 2026-12-07 - Finanza e Analisi sito (Nas)
- Prossime scadenze → «Spese per categoria, media mensile» con mese di partenza scelto da Nas, per confrontare il mese con la media.
- Budget rimanente: segno sulla barra di dove dovresti essere oggi, stesso colore (tonalità più scura oltre il segno).
- Analisi: niente grafici lunghi quanto la pagina, usare griglie (anche Spese per categoria), niente spazio vuoto.
- **SITE-ADMIN-EVENT-TYPES-POPUP-2026-12-07 — ACTIVE (sito).** Nas: «Tipi di evento» e Persone fanno schifo, niente limiti/scroll in riquadri, usare popup e grafica. Tipi = griglia di tessere con modifica in popup; Persone/Etichette = pillole. Attività: Completate espande solo la sua scheda e non si chiude da sola. Statistiche: grafici con colore (non grigi).
- **SITE-CALENDAR-CELL-2026-12-07 — ACTIVE (sito).** Nella cella del Calendario il turno è una barra piena larga tutta la cella sotto il numero (scelta A del 7/12, «A adattato al nostro design premium»); niente puntini: eventi come righe colorate, eventi personali solo icona del tipo nel suo colore; agenda con accento sugli eventi; aprire un evento non deve mai cambiare mese, il popup sta al centro. Originale: «proviamo a mettere il badge a destra del numero e manteniamo il background».
- **SITE-NUTRITION-COLORS-POPUP-2026-12-07 — ACTIVE (sito).** Nutrizione: un colore fisso per proteine, carboidrati, grassi e fibre (blu, ambra, rosa, viola); «Aggiungi» è un popup e non una pagina; Alimenti senza evidenziazioni senza motivo; Settimana funzionante. Originale: «usare un colore per proteine, carboidrati, grassi e fibre», «alimenti sotto non si sa perché è evidenziato, e il grafico medio settimanale non funziona», «il tasto aggiungi elemento, invece che essere una pagina, meglio un pop-up».
- **SITE-SALARY-AREAS-2026-12-07 — ACTIVE (sito, poi app).** «Dove va lo stipendio» diviso per AREA di vita (Casa, Auto, Cibo, Salute e corpo, Persona e svago, Risparmio, Anticipi; Altro solo se serve), non più per tipo contabile. Il tipo di una voce lo decide solo il suo piano (fissa, stimata, accantonata, rata, anticipo); senza piano = libera. Riquadri a righe = soldi già bloccati; barra in alto Fisso/Variabile/Risparmio/Libero. Beyfin = Auto (rata). Anticipi = riquadro proprio (scelta 1). Nas: il problema è nei dati (vecchia lista ricorrenti, trattamenti diversi per la stessa voce), da ripulire dopo.
- **SITE-FIN-CATEGORIES-SHORT-2026-12-07 — ACTIVE (sito; app venerdì 11/12).** Categorie spese corte per area: Casa (Affitto, Bollette, Lavori casa), Spostamenti (Benzina, Spese auto, Mezzi), Cibo (Spesa, Fuori), Corpo (Salute, Cura e sport), Acquisti (Vestiti, Oggetti e tecnologia), Tempo libero (Svago e viaggi, Abbonamenti, Persone), Altro. Nascoste nella scelta: Straordinarie, Tasse e PagoPA, Risparmio. Niente parentesi nei nomi, niente categoria con il nome dell'area. Bollette e Spese auto chiedono quale voce (Luce/Gas/Acqua/Condominio; Assicurazione/Bollo/Manutenzione/Lavaggi e parcheggi) per legare il pagamento al piano. Nel database restano i nomi di sempre per le voci legate ai piani; il sito li mostra col nome corto. Affitto = solo 550 €: caparra/agenzia/Mazda in Straordinarie.

- SITE-FIN-CATEGORIES-SORT (2026-12-07 19:45, Nas): lista finale 9 aree: Casa (Affitto, Luce, Gas, Acqua, Condominio, Lavori; arredo va in Shopping, niente tasse casa: è in affitto), Cibo (Spesa, Fuori casa), Spostamenti (Benzina, Assicurazione, Bollo, Manutenzione e lavaggi, Pedaggi e parcheggi, Trasporti: treni bus voli taxi), Shopping (Vestiti, Oggetti e tecnologia), Abbonamenti, Salute e cura (Salute, Cura e sport), Tempo libero (Svago, Hotel e alloggi), Altro (Persone, Altro). Trasporti = nome DB Mezzi. App: venerdì 11/12.
- **NUTRI-MICRO-COLOR-01 — ACTIVE (7/12).** Micronutrienti sito: colore come utilità (verde coperto, ambra sotto la metà, rosso oltre il max del sodio, neutro il resto); nessun testo di spiegazione non richiesto.
