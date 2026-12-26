# LifeOS — registro persistente delle decisioni utente

SIDEBAR-1225 · 2026-12-25 · ACTIVE · Nas tramite Dot («approvo», «prossimo») approva la direzione sidebar 0182021.

REWORK-1224 ACTIVE, 24 dicembre 2026. Nuova candidata isolata, React TypeScript Vite, backend modulare e API versionate, migrazione con D1 staging distinto e dati sintetici. Preservare dati e compatibilita IPA112, vetro soltanto flottante. Prove indipendenti e red/green, no feedback per passi reversibili, Dot solo per ora. Nessun push/deploy/IPA prima dei gate e autorizzazione.

GLASS-FLOAT-1223 ACTIVE, 23 dicembre 2026. Utente in chat: "glassmorphism should only be in floating elements dont u think"; dopo l’anteprima floating-only e la richiesta di conferma estensione a tutto il sito: "do it" (12:28 Rome). Solo webapp: motore fisico @sasivisvan/glass-morphism 1.0.2; vetro su navigazione flottante, menu, dialoghi e comandi realmente sospesi. Schede e controlli statici opachi, nessuna modifica a struttura, posizioni, dimensioni, testi o logica. Molla transform/opacity, riduzione movimento, fallback. No native Worker/IPA.

DOT-QUEUE-1223 ACTIVE, 23 dicembre 2026. Delega Dot per Nas, parafrasi. Completare il recupero locale della coda nativa nel worktree separato. Dot mantiene il journal web. Nessuna nuova esecuzione remota o pubblicazione.

DOT-INTENT-1223 ACTIVE, 23 dicembre 2026. Delega del Dot per Nas, parafrasi. Riconciliare in worktree separato da 430f0b6. Concentrarsi sulla persistenza della coda dopo risposta persa, riavvio e cambio account. Nessun nuovo runner remoto, push, deploy, IPA o dati reali.

DOT-COORD-1222 ACTIVE, 22 dicembre 2026. Delega del Dot per Nas, parafrasi. Codex segue parità iPhone, protocollo nativo e XCTest. Dot segue web, UI, refactoring e Finanza/Auto su ramo separato. Ripresa oraria coordinata. Nessun reset, push, deploy, workflow remoto, dati reali o IPA.

RESUME-1222 ACTIVE, 22 dicembre 2026. Chat utente, parafrasi. Proseguire la roadmap locale e consentire la ripresa senza nuovo prompt dopo il rinnovo della quota. Frequenza oraria scelta dall’assistente. Restano i vincoli di pubblicazione.

SITE-RELEASE-1222 ACTIVE, 22 dicembre 2026. Chat utente, parafrasi. Deploy puntuale sul sito delle modifiche web concordate e verificate. Proseguire la roadmap in locale. Restano separati GitHub, app e IPA.

18 dicembre 2026 - DELIVERY-111-1218 ACTIVE. Utente in chat (parafrasi). Produrre e consegnare una IPA 111 non firmata dopo i controlli mirati, senza deploy. Prova fisica Siri successiva come concordato.

18 dicembre 2026 - SIRI-DEVICE-111 ACTIVE. Spostare solo la prova fisica Siri peso e pasto alla 111 installata. Restano test automatici, altri punti GATE-111-1218 e IPA-GATE-01. Utente in chat: riproverò nella 111. Conferma META-01 in chat: Si, solo la prova su iPhone passa a dopo.



18 dicembre 2026 - POLISH-1218 ACTIVE. Utente in chat (parafrasi). Applicare le rifiniture iOS ad Attività mantenendo la struttura, proseguire sui cinque punti aperti. Il blocco GATE-111-1218 resta attivo.

18 dicembre 2026 - TASKS-NATIVE-1218 ACTIVE. Utente in chat (parafrasi). Attività iPhone. Conservare struttura e interazioni attuali. Scartate le varianti A/B/C. Preferenza per controlli standard iOS, dettagli da approvare prima di modificare la UI. GATE-111-1218 invariato.

18 dicembre 2026 - GATE-111-1218 ACTIVE. Utente in chat (parafrasi). Mockup precedenti respinti. Ricerca e proposte basate sulle liste attuali, nessun restyling approvato. Bloccare la 111 fino a completamento e verifica di Nutrizione, microanimazioni, gestione errori, prestazioni e Siri (pasti e peso su dispositivo). Resta necessaria richiesta esplicita IPA. Studio in docs/previews/attivita-studio.html (parametri ?A, ?B, ?C, ?Bshop, ?Bhabit).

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
3. Fare fetch, preservare lavoro concorrente, commit locale nel solo repository LifeOS. Sempre, push solo su autorizzazione esplicita (conferma permanente 21 dicembre 2026), poi verificare lo SHA remoto. Niente force push.
4. Rendere lo stato corrente raggiungibile dal README del ramo predefinito, indicando il ramo di lavoro quando diverso.
5. Non pubblicare segreti, dati personali o backup. Ispezionare la CI per evitare deploy involontari.
6. Un aggiornamento del repository non equivale a una nuova build o a un deploy. Non cambiare il valore dei risultati di QA per far apparire pronto il prodotto.

Questa regola si aggiunge a META-01; un futuro conflitto di prodotto richiede comunque la tua conferma. È una procedura delle sessioni di lavoro, non una promessa di sincronizzazione quando nessun agente è attivo.


### Aggiornamento continuo, senza promemoria dell’utente

META-01 e META-02 sono obblighi permanenti di ogni sessione LifeOS, non task da eseguire una volta sola. Non aspettare che l’utente chieda di nuovo «salva», «aggiorna il report» o «aggiorna GitHub».

- A ogni nuovo input: rileggere le decisioni pertinenti, distinguere domanda/task/decisione e controllare i conflitti. Salvare automaticamente decisioni, richieste pendenti e conferme; un conflitto resta sospeso fino alla risposta richiesta da META-01.
- Durante il lavoro: aggiornare i documenti interessati quando cambiano codice, difetti, flussi, tecnologie, esiti dei controlli o stato della build. Registrare localmente i checkpoint significativi senza accumulare tutto fino all’ultima consegna.
- Prima di ogni risposta finale o passaggio di sessione: verificare che regole, report e repository descrivano lo stato attuale; se ci sono cambiamenti da conservare, eseguire commit locale. Solo con autorizzazione esplicita fare push e confrontare lo SHA remoto. Se nulla è cambiato, non creare commit vuoti.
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

## Decisioni del 16 novembre 2026 (chat Claude)

Registrate sul ramo `codex/perf-efficiency-01`, non ancora su `codex/revision77`.

- **PERF-AUTONOMY-2026-11-16 — ACTIVE.** «Allora ti lascio carta libera per quanto riguarda l'efficientamento dell'applicazione finché non cambiano le funzionalità.» Le modifiche di sola efficienza non richiedono approvazione preventiva DEV-02. IPA-GATE-01 e il divieto di deploy backend restano validi. Stato del lavoro in [PERF-EFFICIENCY-01.md](PERF-EFFICIENCY-01.md).
- **UI-DESIGN-PREVIEW-2026-11-16 — ACTIVE.** «Lato UI e UX possibilmente magari le modifiche che vuoi fare me le mostri tramite Claude Design.» Precisa DEV-02.
- **NAVIGATION-FIVE-2026-11-16 — SUPERSEDED da NAV-E-SLOT-2026-11-25 (25/11).** Alla domanda META-01 sul conflitto con NAVIGATION-SIX-GLASS-2026-11-13 l'utente ha risposto «Togli Finanza». Cinque voci: Dashboard, Attività, Calendario, Salute, Bloom. Finanza si apre dalla scheda in Dashboard. NAVIGATION-SIX-GLASS-2026-11-13 diventa SUPERSEDED. Non implementata: il candidato 90 resta a sei voci.
- **BLOOM-REDESIGN-2026-11-16 — SUPERSEDED da BLOOM-CATEGORIES-92.** Obiettivo dell'utente: salvare da web e social e ritrovare velocemente con manutenzione minima; le categorie attuali si sovrappongono. Due varianti mostrate in Claude Design; risposta «approvo fai te». Scelta delegata all'assistente: variante B, sola ricerca con filtri automatici, senza categorie da assegnare. Non implementata.

## Decisioni del 16 novembre 2026, pomeriggio (chat Claude)

- **FINANCE-SAVINGS-RESTORE-2026-11-16 — ACTIVE.** Fonte utente: «ho visto che non cé piú la possibilità di pagare una spesa dai risparmi invece che dal budget». Ripristinare per una nuova spesa la scelta di pagarla dai risparmi senza ridurre il budget del mese, accanto a Budget e Piano. Mockup «Nuova spesa - paga dai risparmi» mostrato in Claude Design e approvato con «approvo». Richiede una modifica al Worker: oggi il flusso spese accetta solo `ordinary` o `plan`.
- **FINANCE-SCREEN-REDESIGN-2026-11-16 — ACTIVE.** Fonte utente: «la schermata finanza fa cagare ha 2 tasti grossi e 2 nascosti». Quattro azioni dello stesso peso e tutte visibili (Budget, Analisi, Nuovo piano, Movimenti), nessun menu a tre puntini, Aggiungi spesa in basso. Mockup approvato con «approvo».
- **BACKEND-DEPLOY-SAVINGS-2026-11-16 — autorizzazione puntuale.** Alla domanda «Autorizzi la modifica al Worker e il relativo deploy per far tornare Risparmi?» l'utente ha risposto «approvo». Limitata alla destinazione Risparmi del flusso spese; nessun'altra modifica backend è autorizzata.
- **IPA-DELIVERY-91-2026-11-16 — ACTIVE.** Fonte utente: «approvo, voglio l'ipa, manda tutto in produzione». Soddisfa IPA-GATE-01 per una nuova build di produzione con efficienza, barra a cinque voci, Finanza, pagamento dai risparmi e Bloom. Pubblicazione solo a gate verdi sullo stesso commit; prova su iPhone e accettazione restano distinte. Piano e stato in [BUILD-91-PLAN.md](BUILD-91-PLAN.md).


## Build 92 — 17 novembre 2026

- **UI-FRAMEWORK-92 — ACTIVE.** Rework grafico senza cambiare struttura e posizioni generali. Barra di navigazione nativa iOS. Pulsanti e schede da un unico framework (design system LifeOS, https://claude.ai/artifact/6CtaaD5n3hffmLWL1KSsXs) con regole verificate in CI. Fonte: «approvo ciò che mi hai detto, l'unico dubbio che mi rimane sono non solo i pulsanti della barra, ma i pulsanti in generale ovunque nell'app ... tutto deve seguire un framework (personalizzabile si, ma cmq delle linee gui».
- **UI-LOOK-92 — ACTIVE.** Aspetto iOS nativo. Nessun colore d'accento: stati selezionati e pulsanti neutri in Liquid Glass (grigio/bianco). Titolo e icona delle schede colorati stile Salute di Apple con i colori di produzione (calendario, finanza, nutrizione, peso). Colori dei turni identici a quelli in produzione. Mockup approvato: https://claude.ai/artifact/STKXfKFGybuub97eq9iPyb Fonte: «troppi colori accentati, e sembra troppo un app web invece di un app ios / preferisco graficamente lo stile apple del titolo e icona colorato dei colori attuali che abbiamo, e i pulsanti liquid glass / usa il blu come ac».
- **DASHBOARD-ORDER-92 — SUPERSEDED da DASHBOARD-93-2026-11-21.** Ordine Dashboard: Settimana, Cose da fare, Nutrizione (scheda intera con Aggiungi alimento), Finanza compatta. Dati più importanti nelle zone più viste. Fonte: «per dashboard mantieni la struttura attuale in prod, ovvero settimana, cose da fare, nutrizione e finanza».
- **DASHBOARD-93-2026-11-21 — ACTIVE.** Dashboard come nell'anteprima approvata della build 93: Settimana con prossimo turno, Cose da fare, Nutrizione con obiettivi, Peso e Alimento, Finanza come scheda intera (rimanente, euro al giorno, barra speso/rimane), Prossimi appuntamenti, stato di connessione. Sostituisce DASHBOARD-ORDER-92 dopo domanda META-01. Fonte (21 novembre 2026): «Sì, sostituisci».
- **MACRO-NO-GOALS-92 — SUPERSEDED da NUTRITION-GOALS-93-2026-11-21.** Nessun obiettivo totale per calorie e macro: si mostrano i totali del giorno. Restano i riferimenti di vitamina C e zinco (decisione dell'8 novembre). Fonte: «non abbiamo inoltre un sistema di obiettivo totale per i macro, e non lo voglio sincero, quindi va cambiata la scheda nutrizione attuale».
- **NUTRITION-GOALS-93-2026-11-21 — ACTIVE.** Obiettivi nutrizione come nell'anteprima approvata della build 93: calorie dal TDEE con deficit o surplus oppure fisse; proteine e grassi in g o g/kg (peso medio 7 giorni), carboidrati con il resto delle calorie; Dashboard e Salute mostrano totale / obiettivo con barre. Sostituisce MACRO-NO-GOALS-92 dopo domanda META-01. Fonte (21 novembre 2026): «Sì, sostituisci».
- **IPA-COMPLETE-ONLY-93-2026-11-22 — ACTIVE.** (parafrasi) Per la build 93 niente revisioni intermedie: completare tutte le fasi e consegnare l'IPA completa a gate verdi; l'accettazione resta la prova su iPhone. Fonte (22 novembre 2026): «io voglio solo ipa completo capisci o no?».
- **SITE-PARITY-2026-11-22 — ACTIVE.** Il sito non deve mai avere meno dell'app: funzioni e soluzioni grafiche dell'app vanno portate sul sito, 1:1 o di più; nella mappa Dove va lo stipendio ogni riquadro mostra testo. Fonte (22 novembre 2026): «il sito non deve mai avere meno dell'app ma 1:1 o di più».
- **FOOD-DIARY-SERVER-2026-11-22 — ACTIVE.** Il diario alimentare è condiviso tramite il server: si registra dal telefono e si modifica anche dal PC; il peso resta solo in Apple Salute. Fonte (22 novembre 2026): «only food diary because the food diary i can edit it from pc and log it from phone».
- **DEPLOY-WORKERS-93-2026-11-22 — ACTIVE.** Eccezione a IPA-DELIVERY-93 limitata a lifeos-native-test e lifeos: Claude li distribuisce con flussi GitHub Actions che conservano database, accesso e segreti, con verifica e ritorno automatico. Fonte (22 novembre 2026, risposta alla domanda META-01): «fai te il deploy ti do il permesso».
- **SPACING-SYSTEM-2026-11-22 — ACTIVE.** Spaziature di tutta l'app sulla scala aurea: 5 (titolo→valore, valore→barra), 8 (righe dentro una scheda), schede 13 sopra/sotto e 16 ai lati, 13 tra schede, 21 tra sezioni, 16 ai bordi. Testate delle schede senza altezza forzata a 44 pt: la scheda intera è il tocco. Fonte (22 novembre 2026): «confermo le spaziatura, ma fammi vedere un anteprima di tutte le modifiche, soprattutto la spaziatura».
- **SITE-ADMIN-HUB-2026-11-23 — ACTIVE.** Il sito gestisce alimenti, micronutrienti, fibre e obiettivi, con istruzioni di importazione sempre visibili (anche per altre AI); Admin più completo; nuovo pannello Avvisi sul sito con notifiche create dall'utente in base a criteri. L'app resta leggera e si limita all'essenziale (legge obiettivi e regole dal server, mostra le notifiche). Comprende le notifiche della preghiera (quali preghiere, anticipo, on/off). Nella build 95. Fonte (23 novembre 2026): «voglio che sia principalmente il sito a fare alcune di queste cose»; «anche poter gestire le notifiche della preghiera e per quali ecc»; «Dentro la 95».
- **FINANCE-ANALYSIS-RANGE-2026-11-23 — ACTIVE.** Analisi: il mese di inizio del Ritmo lo sceglie l'utente in app e sito (non più fisso); Giorno per giorno è un calendario 1–31 con la spesa tipica di ogni giorno su tutti i mesi scelti, non un mese singolo. Fonte (23 novembre 2026): «fammi decidere a me da quale mese iniziare direttamente dall'app/sito […] la spesa giorno per giorno di tutti i mesi».
- **IPA-DELIVERY-94-2026-11-23 — ACTIVE.** Via all'IPA 0.10.32 build 94: candidato completo e pubblicazione solo a gate verdi; controlli dello stato ogni 5 minuti. Fonte (23 novembre 2026): «ti do il via, e non controllare ogni minuto, controlla ogni 5 minuti».
- **DESIGN-PASS-94-2026-11-23 — ACTIVE.** Passata di design su tutta l'app per la 94: pulsanti disegnati 44 in basso e 34 nelle schede/tondi/pillole con tocco 44; testi 28/17/15/13/11 con numero e unità della stessa dimensione; testate uniformi; righe 44/34; raggi 21/13/pillola; un colore per sezione e colori di stato solo per stati; icone uniformi; stati vuoti di una riga; scorrimento senza ricalcoli; controllo automatico. Prima l'anteprima di tutte le modifiche rispetto alla 93. Fonte (23 novembre 2026): «Si tutto, ma sempre la proposta di tutte le modifiche rispetto alla 93 adesso».
- **HEALTH-GRID-3X2-92 — SUPERSEDED da HEALTH-TREND-93-2026-11-21.** Riepilogo Salute 3×2: TDEE, Peso previsto, Peso / Calorie, Media calorie, Media proteine, in un'unica scheda poco affollata. Fonte: «il grid 2 colonne e 3 righe va cambiato in 3 colonne per 2 righe. in una riga tdee, peso previsto e peso, e sotto le calorie la media calorie e la media proteine».
- **HEALTH-TREND-93-2026-11-21 — ACTIVE.** Salute come nell'anteprima approvata della build 93: calorie del giorno con obiettivo e barra per macro, micronutrienti in evidenza, Diario, Andamento con periodo 1/3/6 mesi e quattro valori (Peso, TDEE, Media calorie, Media proteine), grafico Peso e simulazione con peso previsto, grafico Calorie per giorno; Peso e Alimento sopra la barra. Sostituisce HEALTH-GRID-3X2-92 dopo domanda META-01. Fonte (21 novembre 2026): «Sì, sostituisci».
- **SUPPLEMENTS-PERSONAL-ONLY-92 — ACTIVE.** Nessun integratore preimpostato (generico o di marca); la scheda Integratori mostra solo voci personali. Fonte: «integratori non so se gli hai aggiunti te o chat gpt ma ci sono dei integratori preimpostati e non li voglio, gli integratori gli aggiungo solo io. Conferma META-01: «Sì, togli tutti»». Sostituisce: CATALOG-BRANDS-UNITS-HISTORY-2026-11-12 (parte integratori con marca), CATALOG-NAVIGATION-2026-11-13 (parte integratori preimpostati).
- **BLOOM-CATEGORIES-92 — ACTIVE.** Categorie di nuovo visibili come filtro accanto alla fonte, con creazione, rinomina, eliminazione e assegnazione. Mappa a tutto schermo, ricerca non coperta dalla barra. Fonte: «non trovo le categorie precedenti. Conferma META-01: «Si rimetti le categorie e la possibilità di cambiarle modificarle ecc»». Sostituisce: BLOOM-REDESIGN-2026-11-16 (variante B senza categorie).
- **FOOD-CATALOG-92 — ACTIVE.** Micronutrienti completati anche con stime marcate; porzioni a pezzo dove naturale; nuovi generici secondo lo schema concordato. Fonte: «per gli alimenti controlla anche tutti quelli attuali e aggiungi i micronutrienti (anche stimati) ove non ci sono. inoltre per alcuni alimenti vanno pensati al pezzo, e non ai 100g, come uova ad esempio.».

## IPA-DELIVERY-92-2026-11-17 (ACTIVE)
- Richiesta utente: "make the ipa".
- IPA 0.10.30 build 92 solo a gate verdi sullo stesso commit; prova su iPhone e accettazione restano distinte.

- **HEALTH-FOOD-BUTTON-2026-11-22 — RISOLTO, nessun conflitto.** Chiarimento utente: «io intendevo che alimento deve essere a DESTRA […] COME LO HAI FATTO IN DASHBOARD». In Salute: Peso a sinistra, Alimento a destra, come in Dashboard. Richiesta originale: Testo utente: «non ci credo mi hai lasciato il pulsante alimento sulla scheda salute a sinistra […] devo aspettare di nuovo altre 3 ore adesso per questa cazzata?». Parafrasi: togliere «Alimento» da Salute. In conflitto con HEALTH-TREND-93-2026-11-21 («Peso e Alimento sopra la barra»); domanda META-01 posta il 22 novembre 2026.


## 2026-11-23 · revisione PDF della build 95
- **SPACING-SYSTEM-2026-11-23** (SUPERSEDED da SPACING-SYSTEM-98 il 30/11; sostituisce SPACING-SYSTEM-2026-11-22 dopo conferma META-01 «16 su tutti i lati»): schede con 16 pt su tutti i lati, anche tra contenuto e pulsanti nella scheda.
- **REVIEW-95-FEEDBACK-2026-11-23** (ACTIVE, parafrasi del PDF): pillole non sottili (34 visibili); «Oggi» simmetrico e agenda anche per giorni senza eventi; Salute senza spazio vuoto in alto; mappa dello stipendio con dettaglio per categoria e colori leggibili; controllo del mese del Budget più piccolo; Analisi senza spazio sprecato; Spese per categoria con scelta di mesi e categorie; Movimenti con ricerca e filtri compatti; Nuova spesa con ripartizione scelta dall'utente tra budget, rate e risparmi.
- **SALARY-MAP-COLORS-2026-11-23** (ACTIVE, eccezione limitata a FINANCE-PALETTE-2026-11-21 dopo conferma META-01): solo la mappa dello stipendio ha 4 colori distinti per gruppo; toccando un gruppo si apre la sua mappa, come sul sito.
- **ACCOUNT-ROW-2026-11-23** (ACTIVE): nel nuovo movimento niente riga Conto, il conto è sempre lo stesso.
- **REFERENCE-GAPS-95-2026-11-23** (ACTIVE, «completa tutti i punti»): prima della IPA 95 bolletta con piano ripartita, quote del piano dai risparmi, pagamento con differenza ripartita, Categoria e Voce su due righe.
- **SUPPLEMENT-STACK-2026-11-23** (ACTIVE): stack di integratori registrabili con un tocco, gestibili anche dal sito.
- **FOOD-QUICK-ADD-2026-11-23** (ACTIVE): Aggiungi alimento apre la ricerca con il campo quantità; il + registra con quella quantità; macro a mano restano come opzione secondaria; Ripeti da ieri; Siri e widget.
- **FOOD-QUICK-ADD-2026-11-24** (ACTIVE, scelta A dell'utente, sostituisce FOOD-QUICK-ADD-2026-11-23): un solo campo «avena 63», il + registra quei grammi, il campo si svuota; senza numero chiede la quantità; integratori con «Dose abituale».

## 2026-11-24
- **REVIEW-95B-2026-11-24**: macro a mano 2×2 + tastierino; Spesa a rate da proporre con un visual; Cronologia a colonne; niente scheda Trasferimento; contrasto da rimisurare; Ritmo con etichette corte; rivedere tutti i test UI; IPA 95 non ancora.
- **MICRO-BREAKDOWN-2026-11-24**: toccando un micronutriente si vedono i cibi che lo compongono.
- **SITE-GRAPHICS-2026-11-24**: il sito deve sfruttare il potenziale grafico del web.
- **SITE-GRAPHICS-STYLE-2026-11-24** (ACTIVE): «tutto il sito deve essere graficamente avanzato, e ciò non significa mettere glow a caso, basta un design minimal ma studiato e con shadows e contrasti adatti». Tutte le sezioni; niente aloni decorativi; ombre misurate e contrasti adeguati.
- **ALERTS-CLARITY-2026-11-24**: tutti gli avvisi visibili, dove e come arrivano (suono, sveglia), più personalizzazione e modelli.
- **FINANCE-ENTRY-SIMPLIFY-2026-11-24** (ACTIVE): una sola strada, Nuova spesa, con divisione standard risparmi / budget / rate (anche bollette) e «già registrato» per i piani; via «Registra pagamento»; piano solo per anticipo di budget, fondo senza scadenza, spesa ricorrente (fissa/stimata da fondere); rate fuori dai piani; poche schermate. Proposta visiva prima di implementare.
  - Risposte 24/11: Obiettivo tolto (si usa il Fondo); i 6 piani a rate attivi restano ma come spese rateizzate; da ora le rate sono spese rateizzate.
- **CATEGORY-ADMIN-2026-11-24** (ACTIVE): gestione completa di gruppi e voci in Admin sul sito, letta dall'app senza IPA; elenco delle categorie non attive con spostamento dei movimenti dove sceglie l'utente; proposta di categorie mancanti da applicare a scelta.
- **ANALYSIS-START-PICKER-2026-11-24** (ACTIVE): il mese di inizio dell'Analisi si sceglie nella scheda Ritmo con mese e anno liberi.
- **UTILITY-LEVELLING-2026-11-24** (SUPERSEDED da BILL-PAST-MONTHS-2026-11-24): «let's do only the auto levelling. I dont want the free vs earmarked.» La quota del Ricorrente stimato è un impegno (i soldi restano nei risparmi, le bollette si pagano da lì); dopo ogni bolletta quota = media 12 mesi + recupero dello scarto sui mesi successivi (almeno 3), poi torna alla media. Niente vista «liberi vs già destinati».
- **NEUTRAL-TIMES-WORDING-2026-11-24** (ACTIVE): «tra le regole c'era di non usare esplicitamente queste parole». Testi visibili neutri: «Orari», «Prossimo orario», nessun nome arabo (regola presente nel test di base, ora registrata).
- **BILL-PAST-MONTHS-2026-11-24** (ACTIVE, confermata «yes»): mesi passati mai modificati (competenza solo per media e Analisi); quota stimata = media 12 mesi; eccedenza scelta al pagamento: Risparmi, Questo mese o Prossimi mesi (predefinito); bolletta più bassa: il resto resta nel piano. Sostituisce UTILITY-LEVELLING-2026-11-24 e la clausola di ricalcolo di FUNDING-BLOCK-2026-11-21.
- **GUIDES-INFOGRAPHICS-2026-11-24** (ACTIVE): Guide e infografiche (tutorial) nell'app e sul sito.
- **FIBRE-GOAL-2026-11-24** (ACTIVE): Obiettivo anche per le fibre, impostabile e visibile come gli altri.
- **SITE-ALERTS-ONLY-AVVISI-2026-11-24** (ACTIVE): Gli avvisi della Finanza compaiono solo nella sezione Avvisi, non anche in Finanza.
- **TIMES-MONTH-CALENDAR-2026-11-24** (ACTIVE): Oltre all'orario di oggi, un calendario con gli orari di tutti i giorni.
- **CALENDAR-PRIVATE-ENTRY-2026-11-24** (SUPERSEDED da EVENT-TYPES-CUSTOM-97, 28/11): voce privata nel calendario, testo nascosto e conteggio consultabile; contenuti solo sul server, nessun dettaglio nel repository pubblico.
- **SITE-CALENDAR-REDESIGN-2026-11-24** (ACTIVE): Il calendario del sito va ridisegnato: non un riquadro quadrato, colori migliori.
- **CALENDAR-RAMADAN-EID-2026-11-24** (ACTIVE, risposta «Explicit names»): promemoria automatici con nomi espliciti Ramadan, Eid al-Fitr, Eid al-Adha. Eccezione limitata a questi eventi; NEUTRAL-TIMES-WORDING resta attiva per il resto.
- **NUTRITION-TOLERANT-2026-11-24** (ACTIVE): «devono essere molto permissivi». Avviso solo oltre +25 % calorie, doppio delle proteine, +50 % degli altri macro; sotto l'obiettivo nessun avviso.
- **LIFE-STATS-2026-11-25** (ACTIVE): «i want the statistics i told u about». Sezione Statistiche (app: Dashboard; sito: vista Statistiche): turni per mese, spese e calorie medie per tipo di giornata, note private per mese/persona/tipo di giornata dietro Face ID; frasi sulle differenze, mai cause. Non sostituisce Avvisi.
- **INCONTRI-NAME-2026-11-25** (SUPERSEDED da EVENT-TYPES-CUSTOM-97, 28/11): «Incontri ma con un altra icona» … «scelgo 6». La voce ex «Privato» si chiama «Incontri» con icona sparkles in app e sito; niente cuori o fiamme. Resto di CALENDAR-PRIVATE-ENTRY invariato.
- **SITE-FIRST-CUSTOM-2026-11-25** (ACTIVE): «volevo rendere quasi ogni parte dell'app che ha senso customizzare, renderla customizzabile [...] metterle nel sito [...] sull'app tenere solo le cose effettivamente essenziali». Le modifiche frequenti non devono richiedere una nuova IPA.
- **ANALYSIS-DEEP-2026-11-25** (ACTIVE): «Io volevo molto di più». L'analisi deve combinare liberamente i dati, non solo spese/calorie per turno.
- **STATS-SITE-ONLY-2026-11-25** (RESOLVED_NOT_CONFIRMED: «anche un minimo di essenzialità di analisi va tenuto»; LIFE-STATS resta nell'app): togliere Statistiche dall'app e tenerle sul sito; in conflitto con LIFE-STATS-2026-11-25 (anche nell'app). Domanda META-01 posta.
- Nota non decisionale 25/11: l'utente chiede di valutare Finanza nella barra e l'unione Calendario + Attività («valutiamo, dimmi te»); NAVIGATION-FIVE-2026-11-16 resta attiva.
- **APP-ESSENTIALS-2026-11-25** (ACTIVE): l'app tiene l'essenziale e uno sguardo veloce alle analisi utili; in Finanza togliere le analisi ripetitive. «Non c'è bisogno di avere un'opzione analisi nell'app, non la voglio».
- **SITE-LAYOUT-CONFIG-2026-11-25** (ACTIVE, da progettare): layout Dashboard (ordine, visibilità, dimensioni, colori) e impostazioni rare configurati dal sito, letti dall'app senza IPA.
- **ANALYSIS-SITE-FREEHAND-2026-11-25** (ACTIVE): «fai te quello che ti pare, aumentando di molto il livello attuale».
- **NAV-OPTIONS-2026-11-25** (in valutazione): simulazione realistica delle opzioni di barra con pro/contro; se accettata l'ordine sarà Dashboard, Calendario, Salute, Finanza, Bloom.

- **NAV-E-SLOT-2026-11-25 — ACTIVE, conflitto con NAVIGATION-FIVE-2026-11-16 confermato.** Testo originale: «E con quinto tab variabile (Finanza o Bloom, scelto dal sito), confermo». Barra: Dashboard, Attività, Calendario, Salute fissi; quinto tab Finanza o Bloom scelto in Admin sul sito (impostazione `app-layout`), letto dall'app alla prossima apertura senza IPA. L'altro si apre dalla sua scheda in Dashboard. Predefinito Finanza. NAV-OPTIONS-2026-11-25 risolta.

- **FOOD-SYNC-DELTA-2026-11-25 — ACTIVE.** Richiesta diretta (testo originale nel JSON). Alimenti sincronizzati telefono ⇄ sito: il sito legge dal cloud, il telefono tiene una copia locale e scarica solo le modifiche, senza bloccare l'app e senza rileggere tutto a ogni accesso (limiti gratuiti). Implementata con `listFoodChanges` (stamp), tombstone tramite trigger D1, controllo al massimo ogni 5 minuti salvo modifiche da inviare.

- **FOOD-DB-RESET-2026-11-25 — ACTIVE.** Richiesta diretta (testo originale nel JSON). DB alimenti da zero con base curata (304 alimenti, 38 con varianti Stato/Pelle, pesatura con osso), sfoltibile dal sito; integratori dell'utente conservati; backup prima di cancellare; varianti scelte con pulsanti nell'app e sul sito; cataloghi di marca e Open Food Facts non più proposti.

- **TRANSCRIBE-SITE-2026-11-25 — ACTIVE.** «puoi aggiungermi questo solo nel sito?»: sezione Trascrivi solo sul sito; trascrizione nel browser con Whisper (transformers.js), audio mai inviato a server, modello scaricato una volta da Hugging Face.

- **FOOD-VARIANT-DEFAULT-2026-11-25 — ACTIVE.** «di default preferisce mostrarmeli crudi e come seconda opzione cotti»: variante proposta cruda/fresca, poi cotta, poi le altre; cercando «lessa» si apre quella. FOOD-DB-RESET eseguito subito su indicazione dell'utente (continuità: la base entra nello stesso passaggio).

- **IPA-DELIVERY-95-2026-11-25 — ACTIVE.** IPA 95 ora (0.10.33 build 95) con quanto pronto; Finanza ridotta e layout Dashboard dal sito nella 96. Controllo completo e test su più runner in parallelo («use the tactic … run multiple threads … as fast as possible»). Accettazione solo dell'utente.

- **FOOD-LOG-EDIT-2026-11-25 — ACTIVE.** «u need to add the feature to edit already logged in foods, per evitare di eliminare un cibo e rimetterlo solo perché ho sbagliato qualche grammo»: tocco sulla riga del diario → foglio Modifica (quantità, ora), valori ricalcolati in proporzione, aggiorna Apple Salute e sito. Entra nell'IPA 95; mockup https://claude.ai/artifact/PvtumJuet68b5X6ATm7BaP approvato («Yes, go ahead»).

## 2026-11-25 · Finanza, contanti
- **FINANCE-CASH-ON-SPEND-2026-11-25** (ACTIVE): «i contanti non li conto come prelievi perché li conto quando li spendo come contanti». I prelievi non si registrano; le spese in contanti si registrano quando avvengono. Il saldo dell'app sul conto include i contanti non ancora spesi; le riconciliazioni confrontano saldo banca + contanti.
- **EXPENSE-ROUTING-EXPLICIT-2026-11-25** (ACTIVE, risposta «Sì, entrambi» alla proposta dell'assistente): il modulo spesa preseleziona un piano solo se è l'unico candidato ed è ricorrente (fisso/stimato). Obiettivi e fondi solo su scelta esplicita, con avviso se il pagamento chiude l'obiettivo. «Paga con Nuova spesa» resta preimpostato. App corretta; sito corretto con deploy autorizzato a parte (BACKEND-DEPLOY-ROUTING-EXPLICIT-2026-11-25).
- **BACKEND-DEPLOY-ROUTING-EXPLICIT-2026-11-25 — autorizzazione puntuale.** Alla domanda «Autorizzi la correzione e il deploy del sito per la stessa preselezione?» l'utente ha risposto «Sì, correggi il sito». Limitata alla patch del modulo spesa del sito su entrambi i Worker; nessun'altra modifica backend autorizzata.

- **SALARY-MAP-PLAN-KIND-2026-11-26 — ACTIVE.** «sul sito assicurazione è messo da parte (giustamente). Sull'app invece va negli impegni del mese» → «Yes, align it»: nel grafico dello stipendio l'app classifica le quote dei piani come il sito (ogni mese → Impegni; ripartite su più mesi, obiettivi e fondi → Messo da parte). Build 96.

- **APP-LAG-2026-11-26 — ACTIVE.** «tutta l'app lagga [...] verifica da cos'è causato, se la sincronizzazione o cosa»: causa individuata nella sincronizzazione ogni 30 s (scarica tutto, decodifica sul thread principale, riscrive l'archivio e ridisegna anche senza cambiamenti, rilegge tutta la libreria Bloom). Correzione nella 96: ogni 2 minuti, decodifica in background, niente salvataggi né ridisegni se i dati sono uguali, Bloom ogni 5 minuti salvo modifiche. Non misurata sul telefono.

- **SALUTE-REDESIGN-2026-11-26 — ACTIVE, da fare.** «add it to the things to do but no ipa yet»: Salute in un solo verde di Apple Salute nello stile dell'app, scheda calorie simmetrica, curva del peso con Swift Charts completa (scala, griglia, area, Oggi, lettura al tocco). Mockup https://claude.ai/artifact/XcdUUjRgZQtNwvvgPjmSmz (v5).
- **IPA-HOLD-2026-11-26 — ACTIVE.** «no ipa yet»: nessuna IPA della 96 finché l'utente non la chiede.

- **CATEGORY-TOOLS-96-2026-11-26 — ACTIVE.** «it doesnt work [...] D1 daily operation limit 91%» / «Sposta [...] nulla è stato spostato»: ricerca delle categorie in uso con una sola lettura sul server e spostamento di una categoria in un colpo solo, con il numero di movimenti spostati e rimasti. Causa del limite D1: ogni «Cerca nei movimenti» leggeva 36 mesi interi (~700.000 righe).

- **DASHBOARD-TRIM-2026-11-26 — PENDING_CONFIRMATION.** «da app dashboard va tolto statistiche e prossimi appntamenti»: in conflitto con DASHBOARD-93-2026-11-21 (Prossimi appuntamenti) e LIFE-STATS-2026-11-25 (Statistiche nell'app dalla Dashboard). Domanda META-01 posta.
- **SALUTE-SINGLE-ENTRY-2026-11-26 — SUPERSEDED (7/12, da NUTRITION-STATS-103).** Un solo ingresso per ogni sezione di Salute (Cronologia; Statistiche con peso/simulazione, calorie, TDEE e impostazioni della simulazione). Precisa SALUTE-REDESIGN.
- **RENAME-EVERYWHERE-2026-11-26 — ACTIVE.** «farmi rinominare [...] i nomi dei piani o delle spese ecc in tutta l'app»: si rinomina dove lo si vede. Ambito da confermare.
- **PLAN-DETAIL-RICH-2026-11-26 — ACTIVE.** «nei dettagli piano [...] molti più dati [...] i suoi movimenti»: contenuti da confermare, mockup prima.

- **Risposte META-01 del 26/11/2026.** DASHBOARD-93-2026-11-21 → SUPERSEDED da **DASHBOARD-93-2026-11-26** (senza Prossimi appuntamenti e Statistiche, «Yes, remove it»). LIFE-STATS-2026-11-25 → SUPERSEDED da **LIFE-STATS-2026-11-26** (Statistiche solo sul sito, «Site only»). DASHBOARD-TRIM ora ACTIVE. RENAME-EVERYWHERE: piani, spese e movimenti, categorie, tutto ciò che ha un nome. PLAN-DETAIL-RICH: movimenti collegati, storico mese per mese, grafico del fondo con previsione.

- **IPA-DELIVERY-96-2026-11-26 — ACTIVE.** «e veloce che voglio l'ipa»: IPA 96 appena pronte le voci della 96; sostituisce IPA-HOLD-2026-11-26. Precisazione SALUTE-SINGLE-ENTRY: Micronutrienti visibili nella pagina di Salute, Obiettivi dentro «Obiettivi e statistiche»; ingressi: Obiettivi e statistiche, Cronologia.

- **DIARY-MICRO-2026-11-27 — ACTIVE.** «siamo sicuri che epa e dha [...] sono salvati correttamente dal sito?»: gli alimenti sì (stesse chiavi e unità fra sito, server e app); i pasti registrati dal sito no, salvavano solo energia e macro. Ora il sito scrive anche la voce completa per l'app con i micronutrienti scalati sulla quantità (sito f1ea455).

- **SUPPLEMENT-UNIT-2026-11-27 — ACTIVE.** «it still shows Omega-3 Fish Oil 5,5 mg [...] its one capsule»: il sito trattava un integratore senza unità «per 100 g» mentre l'app lo legge per dose, quindi i valori per capsula finivano 100 volte più piccoli (550 mg di EPA+DHA mostrati come 5,5). Sito corretto; Omega-3 e i suoi pasti degli ultimi 30 giorni moltiplicati per 100.

## 28/11/2026 — elenco per l'IPA 97

- **MICRO-VIEW-97 — ACTIVE.** Visualizzazione migliore dei micronutrienti: niente elenco di righe da leggere.
- **FINANCE-MONTH-ONE-TAP-97 — ACTIVE.** Mese con un tocco: a destra il mese successivo, a sinistra il precedente; toccando il centro si apre il menu per un mese preciso.
- **TRADE-REPUBLIC-HIDDEN-97 — ACTIVE.** Trade Republic nascosto per impostazione predefinita, con un pulsante Mostra accanto solo per quel conto.
- **ANALYSIS-CLARITY-97 — ACTIVE.** «5 mesi» e «in un mese tipo di 3925,66» non sono chiari e i mesi sembrano sbagliati: da verificare i dati e riscrivere in modo comprensibile.
- **SALARY-COMPETENCE-RANGE-97 — ACTIVE.** Stipendi per competenza mostra solo da marzo ad agosto: da verificare e correggere.
- **PLANS-SCREEN-97 — ACTIVE.** «Nuovo piano» diventa «Piani»: elenco dei piani, dettagli al tocco, da lì si aggiunge un nuovo piano. Poco ingombro visivo ma tutte le informazioni e funzioni utili. Funzione per cambiare un piano attivo tipo obiettivo (es. assicurazione) in un fondo senza scadenza.
- **PLAN-KINDS-TWO-97 — PENDING_CONFIRMATION.** Solo due tipi di piano: fondo senza scadenza oppure spesa rateizzata.
- **BUDGET-MAP-97 — ACTIVE.** Budget come mappa a rettangoli proporzionali all'importo in tre sezioni: spese a rate, piani, spese del mese non coperte dai piani; sotto il budget finale.
- **SAVINGS-GOALS-97 — ACTIVE.** Meno numeri, più senso e più personalizzazione (mesi, ecc.).
- **HISTORY-REDESIGN-97 — ACTIVE.** Cronologia comprensibile: intervallo di tempo scelto dall'utente, giorni riconoscibili, visualizzazione personalizzabile invece di un elenco infinito.
- **SECTIONS-ICONS-97 — ACTIVE.** Icone allineate.
- **CALORIE-CARD-FITIA-97 — ACTIVE.** Scheda calorie come gli screenshot Fitia: barra quasi dritta e sottile con estremi arrotondati senza bordo grosso, limiti del range consigliato sulla barra con i valori sotto, segno di range migliore, tutti i verdi del cibo uguali (prova il verde di Fitia), peso viola/blu sempre uguale, parti non completate col grigio di Fitia, macro con totale/obiettivo e barra sotto.
- **CALENDAR-TAP-SELECT-97 — ACTIVE.** Toccare un giorno lo seleziona soltanto (niente agenda); cambiando scheda o riaprendo l'app torna a oggi.
- **INCONTRI-EASY-ADD-97 — SUPERSEDED da EVENT-TYPES-CUSTOM-97 (28/11).** Aggiungere un incontro deve essere facile come aggiungere un turno.
- **TASKS-SWIPE-97 — ACTIVE.** Swipe sull'attività per azioni veloci: metti in attesa, elimina, riattiva dall'attesa.
- **DASHBOARD-TODO-BUTTONS-97 — ACTIVE (corretta dall'utente il 28/11).** La lista Cose da fare resta; il menu «Gestisci» diventa due pulsanti piccoli, Attività e Abitudini, in alto a destra della lista. La scheda Finanza non mostra gli ultimi movimenti. Citazione: «intendevo questi due pulsanti, ma minuscoli nel senso come era prima… c'erano direttamente quei due pulsanti in alto a destra». Versione precedente (lista sostituita da due schede grandi) SUPERSEDED: era un'interpretazione sbagliata dell'assistente. Forma scelta dall'utente il 28/11 dal mockup (https://claude.ai/artifact/BmaJvgikL9M5QrktkpEWJm): «Option 1», titolo con icona dentro la scheda come Settimana e Nutrizione, due capsule piccole sulla stessa riga.
- **CAL-SHIFT-COLORS-97 — ACTIVE (28/11).** Calendario del sito con i colori dei turni della guida, rettangoli larghi con testo centrato; bordo della cella selezionata ed eventi nel colore del turno del giorno. Citazione: «usa questi colori anche per il calendario nel sito… voglio i rettangoli wide and text centered e l'accent color selezionato della cella e degli eventi in base al colore del turno».
- **EVENT-TYPES-CUSTOM-97 — ACTIVE (28/11, confermata «Yes, replace it» col mockup https://claude.ai/artifact/HqzY41kQrddHZRE6ADaMbC).** Sostituisce INCONTRI-NAME-2026-11-25, INCONTRI-EASY-ADD-97 e CALENDAR-PRIVATE-ENTRY-2026-11-24 (ora SUPERSEDED); la riservatezza di quest'ultima passa ai tipi privati e gli Incontri esistenti diventano eventi del tipo «Incontro», privato. Testo della richiesta: Eventi personalizzabili: tipi di evento creati dall'utente (con icona e colore riutilizzabili), campo Persone, campi personalizzati e categorie utili per analisi future; al posto di «Incontri» come funzione dedicata. Citazione: «voglio più manualità, tipo la possibilità di aggiungere un evento in base a dei parametri e campi personalizzati e categorie che posso usare come data analysis in futuro. Quindi invece di farti implementare a te "Incontri", implementiamo proprio il campo persone, Il tipo di evento (incontri, preliminari, date) ecc, e insomma voglio questa customizzazione e riutilizzabilità (anche per le icone ecc)».
  - Risposte del 28/11: tipi solo per gli eventi personali («Only personal events»), gli eventi normali restano come sono; un tipo privato mostra solo l'icona e i dettagli con Face ID («Yes, same rule»). Categorie: etichette comuni a tutti i tipi, più i campi propri di ogni tipo («Etichette comuni (consigliato)»).
- **APP-TWEAKS-97B — ACTIVE (28/11 sera).** Macro senza giallo sotto l'obiettivo; più spazio tra i due limiti del range calorie; icona Peso in Salute come il pulsante Peso della Dashboard; Nutrizione in Dashboard solo con la barra calorie (precisa DASHBOARD-NUTRITION-97); verde Fitia anche per titoli, icone e pulsanti di Salute (conferma CALORIE-CARD-FITIA-97); scheda Trade Republic senza il padding in più. Colori per icone e titoli di Bloom e Attività: da valutare con proposta. Nessun conflitto con regole attive. Citazione: «in the app rimuovi la cosa che se non raggiungi l'obiettivo macro è colorato giallo., aumenta lo spazio tra le 2 barre consigliate, il colore icona di peso su salute deve essere uguale al bottone peso su dashboard. Nutrizione su dashboard togli i macro e tieni solo la barra calorie. Valutiamo un colore per le icone e titoli di bloom e attività. Su salute dentro obiettivi e statistiche e i bottoni ecc hanno ancora il verde apple salute quando io ti ho detto usa il verde fitia. Su finanza la scheda trade republic è aumentata drasticamente di padding senza motivo».
- **SECTION-COLORS-97 — ACTIVE (28/11; titolo della pagina sostituito da TITLES-A-97).** «scelgo B» dal mockup https://claude.ai/artifact/4NY88qwX4Td7usWiSYttb5: Attività giallo (#f3c84b), Bloom indaco (#8f95ff) su titolo e icona delle schede in Dashboard, titolo della pagina, pulsanti principali e icona della scheda attiva nella barra; in modalità chiara tinte più scure.
- **TITLES-A-97 — SUPERSEDED da TITLES-MIXED-97 (29/11).** Scelta A dal mockup https://claude.ai/artifact/Y7iJTJ5xnAgHkc3Q7TQYxh: in cima a ogni schermata principale una sola riga, pulsante tondo · capsula di larghezza fissa (data, mese o giorno con ‹ ›, oppure selettore) · pulsante tondo; titoli senza colore. Cambia solo la parte superiore, nient'altro. Sostituisce la parte «titolo della pagina» di SECTION-COLORS-97 (il titolo giallo di Attività non c'è più; l'utente aveva visto la nota nel mockup). **TAB-ACCENT-97:** l'icona selezionata nella barra delle schede prende il colore della propria sezione. Citazione: «scelgo A, ovviamente non mi cambiare cose che non ho chiesto, io parlavo solo della parte superiore, non delle altre schede nelle scheramta. E anche la navigation bar, dai l'accent alle icone nella navbar selezionata».
- **TITLES-MIXED-97 — ACTIVE (29/11, confermata «ok manda gli screen di tutto implementato» dopo i commenti sul mockup https://claude.ai/artifact/GN8zzTbXJgxYiUbLz3Xj6f).** Dashboard: data e prossimo orario nella capsula in cima, barra del turno in 4 parti dentro la capsula (SHIFT-IN-CAPSULE-97). Altre schermate come nella build 97 (Calendario e Finanza senza «indietro» quando sono schede, Salute con «Oggi», Da fare/Abitudini a tutta larghezza). Ogni schermata può avere la sua parte superiore come prima, con una standardizzazione minima; la Dashboard non deve avere spazio vuoto. Sostituisce TITLES-A-97 (ora SUPERSEDED); TAB-ACCENT-97 resta. Citazione: «La dashboard fa completamente cagare, c'è un casino di spazio vuoto, è veramente uno schifo. Quindi bisogna assolutamente trovare una soluzione per quello. Anzi, facciamo una cosa, per le schermate diciamo che ogni schermata può essere diversa come prima, però cerchiamo di standardizzarla comunque generalmente, ecco, almeno un minimo. Però non per forza devono essere tutti uguali».
- **DASHBOARD-NUTRITION-97 — ACTIVE.** Rivedere la scheda Nutrizione della Dashboard: com'è ora non convince.
- **SHIFT-BAR-97 — ACTIVE.** Barra del turno più lunga, divisa in 4 sezioni da 2 ore; entrando durante il turno le sezioni completate hanno una minuscola animazione di completamento; la quarta anche entrando entro 15 minuti dalla fine.
- **USER-INSIGHTS-97 — ACTIVE.** L'utente chiede cosa ho capito di lui e delle sue richieste ricorrenti, con consigli; e dopo l'implementazione proposte e cosa manca.
- Conferme META-01 del 28/11: CALENDAR-TAP-SELECT-97 sostituisce il punto 2 di REVIEW-95-FEEDBACK; CALORIE-CARD-FITIA-97 sostituisce i colori di SALUTE-REDESIGN; DASHBOARD-TODO-BUTTONS-97 sostituisce Cose da fare di DASHBOARD-93-2026-11-26. PLAN-KINDS-TWO-97 in attesa (l'utente ha chiesto quali sono i sei tipi).

- **PLAN-KINDS-97 — ACTIVE.** Anticipa budget com'è; Fondo = fondo senza scadenza + obiettivo, scadenza facoltativa e modificabile nei due sensi (attuali e futuri); Utenza stimata a sé; Rateizza com'è. In attesa di conferma: Spesa ricorrente fissa = Fondo con scadenza che si ripete.
- **SALARY-FROM-MOVEMENTS-97 — ACTIVE.** Stipendi per competenza anche dai movimenti con categoria Stipendio (la tabella Cedolini è ferma ad agosto); 6 mesi di base.
- **WORKFLOW-ADVICE-97 — ACTIVE.** Mockup unico prima del codice; pagina Controllo dati sul sito; build meno frequenti e più grandi; sito come pannello impostazioni.

- **PLAN-KINDS-97 (precisata).** Quattro tipi: Anticipa budget, Fondo (fine facoltativa, nessuna copertura, paga dai risparmi), Utenza stimata, Rateizza; le Spese ricorrenti fisse diventano Fondi senza fine.
- **FUNDS-PAY-FROM-SAVINGS-97 — ACTIVE** (conferma META-01 «yes»): i pagamenti con un Fondo escono tutti dai risparmi; sostituisce FUNDING-BLOCK-2026-11-21 solo per i fondi.

- **IPA-DELIVERY-97-2026-11-28 — ACTIVE.** «Yes, build it» / «spero di avere l'ipa pronto e il sito aggiornato entro domani mattina»: IPA 97 e sito aggiornati entro la mattina, con il mockup approvato; ciò che non è pronto in sicurezza va nella 98, dichiarato.

- **IPA-DELIVERY-97 (precisata 28/11).** «no ma quale ipa 98, voglio tutto nella 97»: tutte le voci del mockup nella 97, compresi i tipi di piano.

- **FOOD-DIARY-SWIPE-98 — ACTIVE (29/11).** «swipe to delete or edit food deve esserci anche sul diario dei cibi in salute»: nel Diario di Salute swipe a sinistra con Modifica ed Elimina (Elimina chiede conferma). Nessun conflitto.
- **TASKS-REVAMP-98 — ACTIVE (29/11, proposta da valutare).** «il pulsante riordina su attività è messo alla cazzo di cane, valutiamo un revamp anche per quell'intera pagina? magari un concetto nuovo rispetto a una normalissima todo list? (ce ne sono a decine che hanno vinto awards)». Mockup prima; se un concetto cambia Da fare/Abitudini (TITLES-MIXED-97) serve conferma META-01.
- **SHIFT-BAR-DETAIL-98 — ACTIVE (29/11).** «graficamente la progress bar integrata li del turno è troppo sempliciotta, it lacks details looks like its just drawn stupidlly»: barra nella capsula più curata, sempre 4 parti, animazioni, senza testo. Mockup prima.
- **TASKS-LISTS-98 — ACTIVE (29/11).** Dopo l'analisi dell'uso reale (fatta in locale): Attività come Liste, una lista alla volta con il numero di cose aperte, niente «Tutte» né sezioni per data, eventi solo nel Calendario, «Aggiungi…» in fondo, «In attesa» ripiegata, completate nascoste, liste della spesa con carrello e «Compra di nuovo», niente Riordina (si trascina). Approvata «Sì, procedi» sul mockup https://claude.ai/artifact/REqMdaXjyv6aFrALpUkZD3. Conflitto META-01 con BUILD93-PREVIEW-APPROVED-NON-FINANCE-2026-11-21 confermato «Sì, sostituisci», solo per la pagina Attività (il resto dell'anteprima 93 resta valido). Citazione: «deve essere free of clutter, simple, and as minimalist as possble but with all actions needed … valuta effettivamente come utilizzo io il tap attività e fornisci un sistema pensato per quello».
- **SHIFT-BAR-A-98 — ACTIVE (29/11).** «A Vetro» dopo i render reali delle varianti A, B, C: segmenti in vetro nel colore del turno, estremi arrotondati, sfumatura con riflesso, segno luminoso sull'ora attuale, lampo delle parti finite all'ingresso; orario sulla barra chiaro invece che grigio. Precisa SHIFT-BAR-97 / SHIFT-IN-CAPSULE-97, nessun conflitto.
- **FOOD-PROMPT-98 — ACTIVE (29/11).** «aggiorna nel sito questo prompt, o devo poterlo copiare e chiedere 1 alimento alla volta o più alimenti»: il prompt finisce con «Alimenti:» da completare con uno o più alimenti, risposta sempre come array JSON; l'import del sito accetta anche un oggetto singolo. Nessun conflitto.
- **FOOD-PASTE-98 — ACTIVE (29/11).** «l'importa alimento sul sito deve poter accettare testo invece che file json proprio il incolla del risultato»: Importa alimenti accetta la risposta incollata (anche con ```json e testo intorno); il file resta come alternativa. Nessun conflitto.
- **NUTRITION-GOALS-PHONE-98 — ACTIVE (29/11).** Obiettivi di nutrizione solo sull'iPhone, tolti da Admin. META-01 «Sì, sostituisci» su SITE-ADMIN-HUB-2026-11-23 e WORKFLOW-ADVICE-97 punto 4, solo per gli obiettivi di nutrizione.
- **STACKS-APP-ONLY-98 — ACTIVE (29/11).** Stack di integratori solo nell'app, tolte da Admin. META-01 «Sì, sostituisci» su SUPPLEMENT-STACK-2026-11-23 (parte sito).
- **ADMIN-GROUPS-98 — SUPERSEDED (30/11) da SITE-ADMIN-ONE-SCREEN-99 per la sola disposizione in gruppi; FOOD-PROMPT-98 resta.** Testo originale: Admin in quattro gruppi uno alla volta (Generale, Finanza, Calendario, Sistema), schede piccole affiancate; il testo per l'AI si copia da Nutrizione › Alimenti personali › Importa (FOOD-PROMPT-98 spostata). Senza mockup («Vai diretto»). Citazione: «il prompt deve essere poter copiato da Alimenti eprsonali su nutrizione invece che admin. Da admin togliamo obiettivi nutrizione, quello meglio lasciarlo solo al tel. anche la stack togliamola da admin. Riordina la scheda admin sfruttando meglio lo spazio per renderlo meno uno scroll infinito».
- **SITE-NUTRITION-98 — ACTIVE (29/11, mockup prima).** Nutrizione del sito a tutta larghezza, aggiunta pasto guidata, integratori con unità (capsule, compresse), registrazione stack (non gestione: compatibile con STACKS-APP-ONLY-98), colori dell'app, elenco alimenti con ricerca tollerante, filtri e ordinamenti.
- **SITE-NO-SCROLL-98 — ACTIVE (29/11).** Tutte le pagine del sito usano lo spazio (colonne, griglie, viste grafiche) invece dello scroll; si parte da Nutrizione. Citazione: «Un po' tutte le pagine del sito sono così, ti forzano a scrollare nonostante ci sia spazio e modi grafici di visualizzare le cose senza quella fatica in più dello scroll».
- **SITE-NUTRITION-GRID-98 — ACTIVE (29/11, approvata con «Sì, costruisci» sul mockup a griglia).** Nutrizione del sito in cinque schede (Oggi, Aggiungi, Micronutrienti, Andamento, Alimenti); ogni scheda è una griglia a 12 colonne con riquadri larghi 3–8 colonne secondo il contenuto, che si riorganizzano sotto 1400, 900 e 600 px. Sostituisce solo il layout a tre colonne di SITE-NUTRITION-98 (i requisiti di quella regola restano). Citazione: «Ma perché non fai diverse schede di grandezza dinamica, responsive? … c'era tipo Bootstrap».
- **NUTRITION-NO-MEALS-98 — ACTIVE (29/11).** Nella Nutrizione del sito, Oggi mostra gli alimenti del giorno in un unico elenco per ora, senza divisione per pasti (Colazione, Pranzo…); anche l'aggiunta chiede solo l'ora. Gli integratori restano a parte. Citazione: «perché c'è scritto pranzo su alimenti? [v]oglio solo gli alimenti Oggi senza divisione pasti».
- **SITE-DASHBOARD-GRID-98 — ACTIVE (30/11, approvata con «Sì, costruisci» sul mockup https://claude.ai/artifact/57ve8J18EFcBtu7RmCvFGg).** Dashboard del sito su griglia a 12 colonne a tutta larghezza, stessi contenuti: riga 1 Budget, Prossimo orario, Meteo, Da fare (3 colonne ciascuno); riga 2 Prossimi giorni (6), Finanza (3), Abitudini (3); riga 3 Avvisi a tutta riga. Applica SITE-NO-SCROLL-98.
- **IPA-DELIVERY-98 — ACTIVE (30/11).** «produci ipa»: produrre l'IPA 98 (0.10.36 build 98) dal ramo codex/build93 con lo stesso processo della 97 (collaudo mirato, sei parti della suite, quattro avvii Release, pacchetto verificato, release su GitHub). Accettazione solo dell'utente; nessuna prova fisica.
- **SPACING-SYSTEM-98 — ACTIVE (30/11).** Come SPACING-SYSTEM-2026-11-23, ma sotto l'intestazione comune delle schede (Micronutrienti, Obiettivi, Settimana, Cose da fare, Nutrizione, Finanza, Bloom) 13 pt prima del contenuto invece di 8. Confermato dopo mockup 1:1 prima/dopo (richiesta CARD-HEADER-GAP-98). Citazione: «Tutte le schede» / «Sì, 13 pt».
- **MICRO-FULL-NO-LIST-98 — SUPERSEDED (7/12, da NUTRITION-STATS-103; pagina Micronutrienti tolta).** La pagina estesa dei micronutrienti non deve essere una lista infinita (applica MICRO-VIEW-97 anche alla pagina completa). Mockup prima del codice. (Ambito: App iOS, pagina completa Micronutrienti.)
- **SECTION-ICONS-CENTER-98 — ACTIVE (30/11).** Le icone delle righe Obiettivi e Cronologia vanno centrate verticalmente rispetto al testo. (Ambito: App iOS, Salute, righe Obiettivi e statistiche e Cronologia.)
- **BLOOM-UX-98 — ACTIVE (30/11).** Ripensare Libreria e Mappa di Bloom con una visualizzazione migliore e più curata; mockup prima del codice. (Ambito: App iOS, Bloom (Libreria e Mappa).)
- **BLOOM-SHARE-98 — ACTIVE (30/11).** «Salva su Bloom» nel foglio Condividi di iOS, utilizzabile da qualsiasi app social. Mockup e piano prima del codice. (Ambito: App iOS, estensione di condivisione.)
  Citazione comune (30/11): «ancora non mi risulta che i margini sono ok, e che la lista estesa dei micronutrienti sia visualizzabile non come una lista infinita, le icone obiettivi e cronologia non sono centrate, poi pensiamo a una visualizzazione migliore e più uix per mappa e bloom visto che è stata abbastanza ignorata, inoltre mi serve il "Salva su Bloom" come shortcut condividi da qualsiasi social». Nota: i margini SPACING-SYSTEM-98 non sono nell'IPA 98 (commit e6cb594 successivo).
- **BLOOM-MAP-PINS-98 — ACTIVE (30/11).** Mappa di Bloom con più informazioni sul luogo e grafica più dettagliata; segnaposto a goccia con simbolo e colore (stile Google Maps), personalizzabili per categoria e per singolo luogo. Precisa BLOOM-UX-98. Citazione: «più info sulla mappa, io voglio che le icone siano più stile google maps anche più dettagliata graficamente, con icone personalizzabili».
  Precisazione BLOOM-MAP-PINS-98 (30/11): segnaposto tondi come gli elenchi salvati di Google Maps (pallino colorato, centro bianco, nome accanto), personalizzabili.
- **SITE-BLOOM-MAP-98 — ACTIVE (30/11).** Mappa di Bloom apribile anche dal sito. Sincronizzazione con Google Maps: domanda aperta, nessuna decisione. Citazione: «pensavo più a icone così [screenshot elenco «Da visitare» di Google Maps: pallini rossi con centro bianco e nome accanto], e anche apertura di mappe dal sito (non so se c'è modo di sincronizzarle eventualmente con google maps ecc, te che dici.».
  Precisazione SITE-BLOOM-MAP-98 (30/11): «la mappa deve essere super dettagliata con anche tutti i locali sul sito, e non solo quelli salvati da me ecc, capito?». La mappa del sito mostra tutti i locali della mappa di base, non solo quelli salvati; fornitore da scegliere.
- **IPA-DELIVERY-99-2026-11-30 — ACTIVE (30/11).** IPA 0.10.37 build 99 subito, con 13 pt sotto le intestazioni e icone di Obiettivi/Cronologia centrate; i mockup non approvati restano fuori. Citazione: «cmq intanto produci la nuova ipa, al sito ci pensiamo step by step, cmq scelgo open street map».
  Precisazione SITE-BLOOM-MAP-98 (30/11): mappa del sito con OpenStreetMap; il sito si fa passo per passo.
- **MOCKUPS-98B-APPROVED — ACTIVE (30/11).** Mockup approvati (https://claude.ai/artifact/V5o4nij5aE32dJUy32GffJ): Micronutrienti a griglia con dettaglio, Bloom Libreria, Mappa con pallini personalizzabili e pannello del luogo, Icone personalizzate, «Salva su Bloom» dal foglio Condividi; sito con OpenStreetMap passo per passo. Citazione: «TE LI HO APPROVATI».
- **SITE-ADMIN-ONE-SCREEN-99 — ACTIVE (30/11).** Admin del sito in una sola schermata a tutta larghezza, griglia a 12 colonne senza scroll a 1920x1080, pallini colore tondi; sostituisce i quattro gruppi alternati di ADMIN-GROUPS-98, con conferma esplicita dell'utente. Citazione: «fix this shit and the whole admin page mf / riesci a mettere tutto in una schermata invece che 4 divise? / Sì, pubblica».
- **SITE-PAINT-PERSONAL-99 — ACTIVE (30/11).** Sito: eventi personali da «Dipingi turni» (tipo con Pennello + persona, tocco sui giorni) come nell'app; niente «Personali» sopra l'agenda; salvare chiude il popup. Citazione: «quando aggiungo un incontro mi riapre il nuovo popup anche se lo salvo, cmq dovrebbe essere su dipingi turni e non in alto sull'agenda».
- **ET-DELETE-99 — ACTIVE (30/11).** Tipi di evento eliminabili (con i loro eventi, dopo conferma con il numero), oltre all'archivio; gestione dei tipi da migliorare con mockup prima del codice. Citazione: «un tipo devo poterlo eliminare se voglio (oltre all'archivio), cmq la gestione deve essere migliore».
- **SITE-BLOOM-ALERTS-99 — ACTIVE (30/11).** Bloom (libreria a griglia, Riscopri, dettaglio, mappa OpenStreetMap con tutti i locali) e Avvisi del sito come nei mockup approvati, senza scroll di pagina. Citazione: «si e anche la mappa che non l'hai messa».
- **SITE-RESTRUCTURE-REST-99 — ACTIVE (30/11).** Ristrutturare tutte le pagine del sito non ancora rifatte (Attività, Calendario, Finanza, Statistiche, Trascrivi, Guida) e semplificare aggiunta e rimozione degli eventi personali nel Calendario; mockup prima. Citazione: «calendario: gestire gli eventi speciali tipo incontri è palloso, l'aggiunta è semi complicata e la rimozione troppo complicata / sezione attività, ristrutturale come le altre, anzi fallo con tutte le schede che ancora non sono state ristrutturate».
- **SITE-ALL-99-APPROVED — ACTIVE (30/11).** «implementa tutto»: pagine rimaste del sito come nei mockup, gestione tipi di evento, e regola di sicurezza allargata per Trascrivi (worker blob, jsDelivr, Hugging Face, WebAssembly).
  Precisazione IPA-DELIVERY-99 (30/11): «la cosa di micronutrienti e salva su Bloom deve venire con l'IP a 99.» — l'IPA 99 include Micronutrienti, Bloom e «Salva su Bloom»; la prima esecuzione senza queste novità è stata annullata.

## Feedback 1 dicembre 2026 (piano in [PLAN-2026-12-04.md](PLAN-2026-12-04.md))

- **HABIT-NOTIFY-100 — ACTIVE.** Notifica per singola abitudine attivabile dal popup dell'abitudine; richiede IPA: da fare nella 100, non ora. Provvisorio senza IPA: avviso custom da Avvisi del sito. Citazione: «voglio implementare la notifica abitudine specifica (se richiede una nuova ipa salviamo questa cosa in cose da fare ma non facciamolo ora)».
- **FEEDBACK-2026-12-01 — ACTIVE.** Correzioni richieste (parafrasi): Bloom sito (anteprime, Testo/Appunti chiari, nota con solo titolo = citazione, dettaglio veloce e moderno, Apri link migliore, svuota cestino e archivio insieme, categoria Non categorizzate); Admin (avvisi colorati per stato, spazio database leggibile, icona tipo evento, meno testo, più colore); Guida tolta dal sito; Avvisi (meno testo, info in popup, colore, scheda finanza ordinata); Nutrizione (grafico settimana compatto); Finanza (schede ordinate, Analisi Ritmo da verificare, stipendio di riferimento visibile sul sito, margine Stima patrimonio); Calendario sito (celle compatte, allineato all'agenda); Attività sito (grafica moderna); Bloom app (sincronizzazione, eliminazione, cestino, link non come carosello, testo, modifica foto dalla miniatura); Attività app (In attesa tutte, trascinamento anche in attesa, meno margini); popup Abitudini ripensato; Calendario app allineato al sito (aggiunta eventi personali semplice, niente frecce mese). Niente codice né mockup fino al via; sessione prevista venerdì 4/12 ore 19. Citazione: «Non implementare ne mockup ne niente [...] per adesso stila solo il piano d'azione».
- **BLOOM-NO-MAP-100 — ACTIVE (confermata «ti do si a tutte le domande» (1/12/2026)).** Togliere mappa e categoria Luoghi nella 100 ed esportare i luoghi verso Google Maps. In conflitto con BLOOM-MAP-PINS-98, SITE-BLOOM-MAP-98, SITE-BLOOM-ALERTS-99 (mappa), BLOOM-UX-98 (Mappa). Citazione: «La categoria luoghi è quella più complicata [...] tanto vale usare google maps (magari importanto già tutti i luoghi che ho io su lifeos), e ci segniamo un promemoria per togliere la mappa dal prossimo IPA (non ora, nella versione finale n. 100)».
- **BLOOM-NO-SOURCE-2026-12-01 — ACTIVE (confermata «ti do si a tutte le domande» (1/12/2026)).** Nessun filtro Fonte. In conflitto con BLOOM-CATEGORIES-92 («filtro accanto alla fonte»). Citazione: «togli il "Fonte" da insta o tiktok che non mi interessa / Anche sull'app non voglio il tasto fonte come categoria».
- **SITE-DASHBOARD-COMPACT-2026-12-01 — ACTIVE (confermata «ti do si a tutte le domande» (1/12/2026)).** Riquadri Budget, Prossimo orario, Meteo più piccoli. In conflitto con SITE-DASHBOARD-GRID-98 (riga 1, 3 colonne ciascuno). Citazione: «Dashboard: budget prossimo orario e meteo enormi per 3 info minuscole.».
- **SALARY-GROUPS-2026-12-01 — ACTIVE (confermata «ti do si a tutte le domande» (1/12/2026)).** Gruppi Utenze (con abbonamenti), Spese rateizzate, Impegni del mese senza «Altre». In conflitto con SALARY-MAP-PLAN-KIND-2026-11-26 e SALARY-MAP-COLORS-2026-11-23 (4 gruppi). Citazione: «vorrei fossero divisi per utenze (compreso piano abbonamento), spese rateizzate (quindi recuperi spese), che dentro impegni del mese non siano raggruppati in altre voci».
- **TEXT-ON-DEMAND-P2 — ACTIVE (confermata «ti do si a tutte le domande» (1/12/2026)).** Proposta P2 del piano: testo esplicativo dietro ⓘ. In conflitto con SITE-ADMIN-HUB-2026-11-23 («istruzioni di importazione sempre visibili»). Citazione: «Qui servirebbero più pop info nelle schede che se voglio capire come funziona vado li, e non troppo testo sempre a schermo».
- Proposte non attive (P1 densità, P3 design system del sito, P4 collaudo visivo, P5 contratto di sincronizzazione Bloom, P6 tipi di nota): vedi il piano; diventano regole solo con conferma dell'utente.
- **Conferma META-01 del 1/12:** «ti do si a tutte le domande» (1/12/2026). Sostituite: BLOOM-MAP-PINS-98 → BLOOM-NO-MAP-100; SITE-BLOOM-MAP-98 → BLOOM-NO-MAP-100; BLOOM-CATEGORIES-92 → BLOOM-NO-SOURCE-2026-12-01 (solo il filtro Fonte); SITE-DASHBOARD-GRID-98 → SITE-DASHBOARD-COMPACT-2026-12-01 (solo riga 1); SALARY-MAP-PLAN-KIND-2026-11-26 → SALARY-GROUPS-2026-12-01; SALARY-MAP-COLORS-2026-11-23 → SALARY-GROUPS-2026-12-01 (gruppi); SITE-ADMIN-HUB-2026-11-23 → TEXT-ON-DEMAND-P2 (solo istruzioni sempre visibili). Proposte P1–P6 del piano approvate come indirizzo. IPA 100 venerdì.
- **SITE-STYLE-HEALTH-2026-12-01 — ACTIVE.** Lo stile del sito segue quello dell'app o della sezione Salute/Nutrizione attuale del sito (gerarchia, poco testo, colore per sezione). Il primo passaggio del 1/12 non basta: restano bug (Svuota Cestino e Archivio, anteprime dei link social assenti, editor dei tipi vuoto con un tipo presente, Avvisi Finanza con interruttori sovrapposti al testo, buchi nella griglia di Finanza e Dashboard). Citazione: «ancora bug. Ancora troppo testo, poca gerarchia e pilastri del UI e UX rispettati. Ancora il svuota cestino e archivio è buggato. Ancora non si vedono le anteprima dei link social dal sito. La vena stilistica del sito deve essere quella dell'app o della sezione Salute attuale del sito».
- **WORKFLOW-MANAGER-SONNET-2026-12-01 — ACTIVE.** Da venerdì 4/12 la chat principale (Opus 5.5, sforzo medio) fa solo da manager e controllore; tutto il codice lo scrivono sottoagenti Sonnet. Citazione: «questa chat è il manager opus 5.5 medio, e tutta la parte coding verrà fatta con sottoagenti sonnet, e questa chat fa da controllore e basta, per risparmiare token».
- **HEALTH-FIX-2026-12-05 — ACTIVE.** Salute: Grafite ovunque; colori con significato nei grafici (peso attuale viola, simulazioni e stime ciano); diario diviso tra cibi e integratori; tastiera automatica sul campo quantità quando si aggiunge un alimento; riga Sezioni su una riga. Pagina di aggiunta nutrienti da riprogettare: prima mockup prima/dopo, poi via di Nas. Citazione: «quando clicco più su un alimento e poi mi apre la scheda per scegliere i grammi deve aprirmi in automatico la tastiera... Voglio la divisione del diario tra cibi e integratori».
- **HEALTH-QTY-SHEET-2026-12-05 — ACTIVE.** Scheda quantità alimento: all'apertura tastiera aperta e valore di default (100) selezionato per scriverci sopra. Resto della proposta approvato. Citazione: «quando si apre questa schermata automaticamente deve esserci la tastiera, il "100" di default selezionato (così posso scriverci subito sopra i miei grammi), per il resto ci sta, approvato, implementalo».

- **APP-REFUND-PLAN-EDIT-2026-12-05 — ACTIVE (app).** Come SITE-REFUND-PLAN-EDIT: il piano di recupero si modifica sempre dal movimento (importo da recuperare, mesi, primo mese, togli piano); il rimborso parziale abbassa l'importo, senza collegare movimenti, mai oltre la spesa. Originale: «il rimborso non voglio che dipenda da un movimento registrato, voglio però poter modificare il piano».
- **APP-SINGLE-ACCOUNT-2026-12-05 — ACTIVE (app).** Solo Trade Republic: niente campo né filtro Conto nei movimenti; il valore salvato resta nei dati. Originale: «basta con questa logica di più conti, io uso solo trade».
- **APP-MOVEMENT-FILTERS-2026-12-05 — ACTIVE (app).** Filtri dei movimenti a pillole Grafite (tipo). Originale: «i filtri per movimenti sono datati».
- **PLAN-PURPOSE-100-2026-12-05 — ACTIVE (app).** Nuovo piano parte da «Devo pagare qualcosa» (Impegni del mese) o «Voglio mettere da parte» (Messo da parte); la mappa stipendio usa la stessa regola. Approvato col mockup prima/dopo («approvato»). Restano i quattro tipi di PLAN-KINDS-97.

- **CAL-AGENDA-PAST-2026-12-05 — ACTIVE.** Agenda: se il giorno scelto è nel passato, mostra solo quel giorno (niente lista dei 30 giorni dopo). Citazione: «Agenda se cerco giorni passati mi mostra tutta la lista di tutti gli eventi dopo, correggi quella logica.» (5/12/2026). Interpretazione da confermare.
- **TIMES-GRID-6-2026-12-05 — ACTIVE.** Calendario degli orari (Dashboard): griglia 3x2 (6 campi), meno spazio, niente buco in basso a destra. Citazione: «01c, asimmetrico essendo la parte in basso a destra vuota, rendili 6 campi, usa meno spazio, stile calendario» (5/12/2026). Sesto orario «Alba» calcolato in NativeTimesGrid (Empoli, formula NOAA); NativeNextTime.swift non è nel repo.
- **CAL-SHIFT-LETTER-2026-12-05 — ACTIVE.** Calendario: badge con la lettera del turno (già in claude/calendar-align-100, 859b725). Nessuna etichetta nei tipi di evento (UI già tolta in NativePersonal100).
- **TIMES-6x1-LOCATION-2026-12-05 — ACTIVE.** Calendario degli orari: righe 6x1 (giorno a sinistra, sei orari: prima dell'alba, alba, mezzogiorno, pomeriggio, tramonto, notte), tutti calcolati sul dispositivo dalla posizione di Nas (approssimata, permesso chiesto una volta; Empoli se negato), niente file di dati. Citazione: «se c'è prima dell'alba ci deve essere anche alba, quindi la griglia diventa 6x1 con i giorni del mese a sinistra ... il calcolo deve basarsi su dove sto, quindi va implementato anche quello» (5/12/2026). Sostituisce TIMES-GRID-6. Resta da fare: Orari della Dashboard («Prossimo orario» e foglio Orari) ancora su NativeNextTime/Empoli.
- **CAL-ADD-V2-2026-12-06 — ACTIVE.** Calendario, «Aggiungi»: solo due scelte, Evento e Evento personale (Attività si aggiunge da Attività, non qui). Evento personale = un solo foglio: Tipo (chip + Gestisci tipi), Quando, Con chi, Dettagli del tipo, Nota. Persone: tasti per riga (matita rinomina, unisci con un'altra); archivia non c'è finché il Worker non ha l'operazione. Citazione: «deve mostrarmi semplicemente se voglio un evento, o un evento personale. (e poi attività di solito la metto da attività, perché l'hai aggiunto qui?)» e «approvato» (6/12/2026). Sostituisce l'elenco unico di IPA 99.
- **PEOPLE-NO-MERGE-BUTTON-2026-12-06 — ACTIVE.** Nelle Persone niente tasto «Unisci» (l'ho aggiunto io senza richiesta). Restano matita (rinomina) e archivia. Citazione: «chi ti ha detto di poter unire 2 persone» (6/12/2026).

## 7/12/2026 · IPA 102 (app allineata al sito)

- Nas: correggere sull'app l'aggiunta di eventi personali («Operazione non riuscita»), lo spazio vuoto tra Agenda e Turni/Personali, Nutrizione che tornando indietro deve andare al giorno prima (domenica), e controllare più eventi personali nella cella.
- Nas: barra budget con il segno di dove dovresti essere oggi, la parte oltre nello stesso colore (più scuro, a righe), come sul sito.
- Nas: niente bordi sulle schede («Apple non lo consiglia»): solo riempimento.
- Sito già approvato e portato sull'app: colori macro (proteine blu, carboidrati ambra, grassi rosa, fibre viola), mappa stipendio Per area / Per natura con Libero verde, categorie finali in 8 aree (ddd7ff0), Calendario scelta A.
- Nas 7/12 (mockup Dashboard app, approvato): Nutrizione e Finanza sulla stessa riga; Peso, Alimento e Nuova spesa come 3 icone in una pillola flottante sopra la barra; margini = token reali (16 schermo e scheda, 21 tra schede, raggio 13); nessuna modifica rimandata a IPA successive: entra nella 102.
- Nas 8/12: Dashboard app approvata («sì»). Barra budget: niente linea disegnata per oggi; stessa logica del sito: parte di mese già trascorsa come banda tenue sotto la spesa, spesa piena fino alla banda, oltre la banda stesso colore più scuro a righe.

## 7/12/2026 · Nutrizione in tre schede (dopo IPA 102)

- **NUTRITION-STATS-103 — ACTIVE.** Salute ha tre posti: Oggi, Obiettivi, Statistiche. Oggi: design e colori attuali, fibre quarta colonna delle macro, micronutrienti fissati in una fila che scorre di lato (illimitati, ognuno con barra), in alto due tasti bianchi Statistiche e Obiettivi. Obiettivi: foglio attuale con − e +. Statistiche (= storico): una riga per valore (peso, calorie, valori scelti), numero a sinistra e grafico a destra; tocco = dettaglio stile Apple Salute (S/M/6M/A, media, min e max, periodi swipabili; M = calendario a colori tranne il peso, che è una linea); tocco su un giorno = alimenti del giorno ordinati per quel valore (la cronologia). Peso con TDEE e Previsione, niente peso obiettivo («noi non abbiamo un sistema di obiettivo»). Tocco sulla scheda calorie = dettaglio Calorie. Niente testo non richiesto. Citazione: «ok lo approvo, procedi con il codice e per l'ipa lo gestirà il coordinatore». Sostituisce SALUTE-SINGLE-ENTRY-2026-11-26 e MICRO-FULL-NO-LIST-98. Mockup: canvas JFKVAMVQSjb5WmwW8FqDDr.

## 10-12/12/2026 · IPA 103 e IPA 104

- **ONE-CHANGE-BUILD-2026-12-10 — ACTIVE (parafrasi dal passaggio di Muse, 11/12).** Nas vuole una modifica alla volta, detta chiaramente, e ogni build deve dichiarare esattamente cosa contiene. Ogni nuova IPA ha un numero di build nuovo (mai ricompilare con lo stesso numero), così in Impostazioni si capisce quale è installata.
- **IPA-104-2026-12-12 — task una tantum.** Nas 12/12: «fai tutto e rispondimi quando finisci» sui punti aperti dopo la 103: (1) macro manuali spariti da Apple Salute, (2) spazio vuoto sopra Turni/Personali, (3) «server occupato» in Admin del sito, (4) Nutrizione indietro di settimana = domenica, (5) €632 nel trasferimento affitto del 27/07 (solo lettura, nessuna modifica al database senza ok), restyle sito stile Pebble solo come mockup; alla fine IPA 104 con link diretto.
- **HEALTH-REPAIR-104 — proposta implementata (non ancora accettata da Nas).** Il diario di LifeOS è la fonte dei pasti: a ogni lettura di Salute, i pasti degli ultimi 30 giorni che Apple Salute non ha più vengono riscritti. Conseguenza: un pasto LifeOS cancellato solo nell'app Salute torna; per toglierlo davvero si elimina dal diario di LifeOS (o dal sito).

## 13/12/2026 · Feedback IPA 104 → IPA 105

- **PERSONAL-DYNAMIC-105 — ACTIVE.** Nas 13/12: «su personali devo vedere prima il tipo. Poi, se il tipo ha dei campi personali da compilare, mi deve mostrare il pop-up subito con quali campi compilarlo. Persone è un campo che io posso rendere la sua compilazione obbligatoria. Ma ad esempio per AULS […] non deve comparirmi un pop-up». L'app segue la configurazione dei tipi sul server, niente tipi o campi cablati. Ogni tipo ha «Persone: No / Facoltative / Obbligatorie». Sostituisce il pennello «una persona come pennello» (INCONTRI-EASY-ADD-97) e la regola del 10/12 «prima il tipo, poi le persone».
- **SHIFT-BRUSH-105 — ACTIVE.** Nas 13/12: niente orario sotto Mattina, Pomeriggio, Notte nel pennello Turni («faccio questo lavoro da 2 anni»); stesse pillole di Riposo e Ferie.
- **HABIT-ADD-ROW-105 — ACTIVE.** Abitudini: «Nuova abitudine» nello stesso stile delle righe sopra (cerchiata da Nas nello screenshot), non una banda grigia a tutta larghezza.
- **FOOD-IMPORT-APP-105 — ACTIVE.** Nas 13/12: «Non c'è la modalità di aggiungi alimenti nell'app forse meglio che la aggiungi»; «voglio un tasto per esportare tutti i nomi dei cibi per far sì che l'IA secondaria non mi dia duplicati»; nomi generici senza specifiche non richieste (es. niente «Coop» se non lo dico). Nell'app: Nuovo alimento › «Importa con l'AI» (testo per l'AI con i nomi già presenti, incolla risposta, duplicati saltati) e «Copia solo i nomi». Interpretazione: la modalità = «Importa alimenti» del sito (il form manuale c'era già). Sito e pulizia database: altro thread.
- **FOOD-DUPLICATE-WARN-105 — ACTIVE.** Nas 13/12: «un sistema che ti avverte di duplicati prima ancora che lo aggiungi sia in app che in sito». App: avviso sotto il nome in Nuovo/Modifica alimento; importazione AI ferma i nomi simili finché non confermi. Stessa regola da usare sul sito (thread pulizia duplicati).

## 13/12/2026 · Apple Salute 1:1 → IPA 106

- **HEALTH-SYNC-106 — ACTIVE.** Nas 13/12: «Voglio che l'app nella prossima ipa possa sincronizzarsi completamente 1:1 con apple health e quindi contenere anche tutte le entry del passato di mesi fa (potrebbe richiedere tempo per fare la sincronizzazione anche verso il mio DB)». L'app legge tutto lo storico di Salute (dal 2014) e lo copia nel DB, un campione per riga, a pagine riprese se interrotte; ciò che sparisce da Salute sparisce dal DB. Tipi (Nas 13/12: «allenamenti (che poi posso vedere anche sul calendario) alimentazione e peso. Bf non ho molto. Passi si, calorie attive no che li conta male apple health. Macro micro alcol si. Sonno battito no. Così diciamo ho le cose principali anche per creare un futuro algoritmo che stima la mia energia»): allenamenti, alimentazione, peso, passi; niente grasso corporeo, calorie attive, sonno, battito. Allenamenti visibili nell'agenda del Calendario. Il diario LifeOS resta la fonte dei suoi pasti (HEALTH-REPAIR-104, ora su tutto lo storico, max 60 per lettura).

## 13/12/2026 sera · Feedback IPA 106 → IPA 107

- **CHART-SCRUB-107 — ACTIVE.** Nas 13/12: «come su Apple Health […] se io clicco c'è tipo una barra che se trascino mi mostra i dati del giorno sopra dove c'è la barra, giusto per capire un attimo i giorni precisi, quanto hanno di quel valore». Nei grafici a barre di dettaglio: tieni premuto e trascina, sopra la barra il giorno (o la settimana in 6M/A) e il valore.
- Errori «annullato» e «Eventi personali non disponibili: aggiorna il server» (screenshot di Nas) da togliere nella 107.

## 13/12/2026 notte · Passi e Allenamenti in Statistiche (IPA 108)

- **STATS-HEALTH-108 — ACTIVE.** Nas 13/12: allenamenti e passi (da Apple Salute) nella pagina Statistiche, su sito e app, nella IPA 108; la grafica prima passa dalla sua approvazione. Dopo il primo mockup: «di allenamenti voglio solo che l'ho fatto e quanto tempo. Il tipo di allenamento non mi interessa» → Allenamenti = giorni allenati e tempo (totale, per allenamento, minuti per settimana, % di giorni allenati per turno), niente tipo né «Per tipo». Passi = media al giorno, giorni sopra 10.000, giorno migliore, totale, per settimana e per turno. Nas: «procedi» sui mockup rifatti.


## 14/12/2026 sera · Ultimo giro prima della fine dell'abbonamento

Fonte: messaggio di Nas del 14/12 22:27 UTC. Le risposte «punto N» di Nas riguardano un elenco numerato di proposte del coordinatore, non riportato qui: sono registrate solo le decisioni che Nas ha spiegato a parole; per le altre vale ciò che è scritto sotto.

- **EXPORT-SHIFTS-NO-14 — ACTIVE.** «Per il punto 2 non voglio l'esportazione.» Esporta turni (getShiftCalendar, Impostazioni) non si implementa: va tolto dall'app. Chiude il difetto noto in `scripts/app-contract-known-gaps.txt`.
- **HEALTH-MIRROR-14 — ACTIVE (precisa HEALTH-SYNC-106).** «Voglio vedere sull'app quello che vedo su Apple Salute, che è sincronizzato 1 a 1, anche se è da altre app, e sono io a eliminare o meno.» Apple Salute e database devono combaciare senza andare in conflitto con eventuali altre app di calorie tracking. L'app non dice «su Salute non c'è, lo elimino» e non cancella dati altrui: i dati presenti in Salute (anche da altre app) compaiono nell'app, e solo Nas decide cosa cancellare. Sostituisce HEALTH-REPAIR-104 (riscrittura automatica dei pasti su Salute): da togliere dal codice.
- **FULL-REVIEW-14 — ACTIVE (task).** Revisione di sicurezza e bug di sito e Worker, con correzioni e test.
- **LAST-IPA-14 — ACTIVE (task).** Un'ultima IPA con tutto dentro, sul link solito (build-<N>/LifeOS-<N>.ipa). È la richiesta esplicita IPA-GATE-01 per questo giro.
- **NUTR-WEEK-14 — verifica.** La settimana di Nutrizione tornando indietro deve andare a domenica: la verifica spetta a chi implementa (già in codice dalla 102). Lo spazio vuoto sopra Turni/Personali «è già corretto» (104).
- **PERF-14 — ACTIVE.** L'app deve essere completamente ottimizzata, «super veloce».
- **FINANCE-FIX-14 — ACTIVE (task).** «Voglio che tu corregga Finanza» (dettagli non specificati: chiedere a Nas quali schermate).
- **NO-SITE-RESTYLE-14 — ACTIVE.** «Non voglio il restyle del sito.» Sul sito solo rifinitura leggera.
- **CODE-CLEAN-14 — ACTIVE (task).** Pulizia completa del codice, il più efficiente possibile, leggibile come scritto a mano da un ingegnere.
- **ALERT-TESTS-14 — ACTIVE.** Test automatici ok, ma gli avvisi arrivano sul sito o sull'app senza diventare spam (raggruppare, soglie).
- **BACKUP-PRIVATE-14 — ACTIVE.** Backup automatico mai pubblico: il repo GitHub è PUBBLICO, quindi non va lì; destinazione privata (da scegliere con Nas).
- **WEEKLY-POPUP-14 — ACTIVE.** Riepilogo settimanale sì, come pop-up nell'app, non come notifica.
- **ALERTS-UNIFIED-14 — ACTIVE.** Tutti gli avvisi seguono la stessa logica e sono modificabili sia dal sito sia dall'app; niente 3 avvisi fissi + custom. Nas decide quali avere; per le notifiche decide lui.
- **YEAR-ANALYSIS-14 — ACTIVE.** Va bene l'analisi dei dati di un anno (calorie, peso, spese ecc.) per ciò che emerge.
- **POINTS-14 — registro delle risposte numeriche (elenco del coordinatore 14/12, punti 1-35).** SÌ: 14 Siri/Shortcuts (Nas: «non so come vuoi implementarlo», proporre), 18 modalità offline completa («assolutamente sì»), 20 revisione sicurezza (login, permessi, dati esposti), 24 report annuale 2026 stile Wrapped (stiloso come Spotify, con animazioni), 25 esportazione completa dei dati in formato aperto, 30 peso con tendenza depurata dall'acqua, 32 Bloom: ricerca nel testo di foto e link, 35 tema chiaro completo per sito e app; più i punti 1-4, 8, 10 (solo privato), 11 (come pop-up), 12 (analisi di un anno) e 9 (pulizia codice) come scritti sopra. NO: 13 widget/Live Activity, 15 lettura scontrini, 16 import banca, 17 previsione fine mese, 19 PWA, 21 Obsidian, 22 assistente (magari in futuro), 23 scheda palestra, 27 spesa intelligente, 28 abbonamenti, 29 turni/straordinari, 31 allenamento suggerito dai turni, 33 mappa spese, 34 obiettivi di risparmio. 26 (notifica serale proteine): no, decide Nas quali notifiche. Punto 2 (Esporta turni): no. Punto 7 (restyle Pebble): no.
- **HEALTH-REPAIR-104 — SUPERSEDED il 14/12** da HEALTH-MIRROR-14 (messaggio di Nas, confermato dal coordinatore): l'app non riscrive né cancella da sola nulla su Apple Salute.
- **APPLE-POLISH-14 — ACTIVE (era PENDING).** Rifinitura del grigio e del contrasto delle schede approvata da Nas; prima un mockup. Colori dei turni e palette sezioni invariati. Sostituisce nel DESIGN-SYSTEM solo il dettaglio «card #1C1C1E senza bordo», se il mockup lo richiede.


- **CONTINUE-109-20261216 - ACTIVE, una tantum.** Richiesta diretta del 16 dicembre 2026, parafrasi: riprendere il lavoro interrotto su app e sito. Restano valide le scelte del 14 dicembre.

- **CLOUD-LEAN-109 - ACTIVE, 16/12/2026, Ambiente LifeOS, richiesta diretta (parafrasi).** Usare il cloud, letture selettive e riepiloghi automatici per contenere il contesto senza ridurre verifiche e qualità.


- **WINDOWS-LOCAL-109-20261216 ? SUPERSEDED nei limiti push/Actions da VERIFY-TREND-109-20261216, task una tantum, 16/12/2026.** Richiesta diretta: diagnosi minima 109 sul ramo attuale, setup a069681 preservato, controlli Windows e commit locale. Citazione: ?Per ora niente push, workflow remoti, deploy, packaging o pubblicazione IPA?. Eccezione META-02 solo per questa sessione confermata alla domanda esplicita con ?si?; regola generale conservata. Registrazione applicata dopo lo sblocco ACL Windows confermato dall utente con ?fatto?.

- **VERIFY-TREND-109-20261216 SUPERSEDED.** Conferma diretta del 16/12/2026: push e Actions per il solo test rimasto, autonomia, nessun gruppo verde ripetuto e nessuna IPA. Supera il divieto temporaneo push/Actions di WINDOWS-LOCAL-109-20261216, ripristina META-02; nessun deploy o packaging. Testo originale nel JSON.


- **EXPENSE-INSTALLMENTS-20261216 ? ACTIVE, task una tantum.** Richiesta diretta: controllare DB e sito e correggere la spesa odierna divisa su gennaio/febbraio. Diagnosi e patch minima autorizzate; dati personali fuori dal repo.
- **EXPENSE-INSTALLMENTS-DEPLOY-20261216 ? ACTIVE, confermata.** Patch sito e ripristino politica rate della sola spesa: eccezione specifica da confermare al divieto deploy VERIFY-TREND-109-20261216 e ai limiti sulle scritture reali. Nessuna IPA o nuovo backend.

Conferma diretta: ?si correggi sito e db?, con estensione al controllo degli altri movimenti e delle destinazioni piani/risparmi/budget per prevenire recidive. Eccezione circoscritta al sito e alla riparazione delle quote; backup privato e verifiche. IPA resta esclusa.


- **RELEASE-SAVINGS-BUDGET-20261216 ? ACTIVE, task dati una tantum.** Richiesta diretta: ?voglio questi [importo personale omesso] indietro nel budget? (citazione oscurata; originale nelle evidenze private). Liberare la sola quota del mese corrente del fondo indicato, gia interrotto, con backup privato e verifica. Nessun cambiamento a mesi precedenti, saldo o regole generali; nessun deploy o IPA.

Eseguito e verificato: restituita la quota del mese corrente richiesta, fondo ancora interrotto; nessuna modifica a saldo, pagamenti, mesi precedenti o successivi. Un solo limite temporale modificato con confronto revisione e rilettura.


- **RESUME-IPA109-20261216 ? ACTIVE, task una tantum.** Richiesta: ?cmq riprendi l?ipa, cosa manca??. Riprese verifiche e riepilogo controlli pendenti; solo job annullato, nessun gruppo verde ripetuto. Interpretazione prudente: nessun packaging o pubblicazione autorizzato dal solo riepilogo di stato.

- DELIVERY-109-20261216 ACTIVE (16/12/2026). Richiesta diretta di completare le verifiche residue e consegnare una IPA 109 dopo esito positivo, evitando duplicati. Conferma diretta META-01: procedere fino al link. Sostituisce VERIFY-TREND-109-20261216. Nessun deploy.

- FEEDBACK-109-20261216 ACTIVE (16/12/2026, feedback diretto, parafrasi). Verifica soglie avvisi Finanza, Siri in errore, ricerca Bloom apprezzata. Nessuna nuova IPA richiesta.

- SIRI-VOICE-109-20261216 ACTIVE (16/12/2026, feedback diretto, parafrasi). Pasto Siri in errore, decimali peso persi, dettatura lenta, uso da bloccato da verificare. Protezioni invariate.

- **SCOPE-110-20261216 ACTIVE** (16/12/2026, utente, parafrasi). Approvate 2.2, 2.3, 2.4 salvo abitudini per turno. Valutare 2.1, escluse 2.5 e 2.6. Per 2.7 vedi LOCAL-SYNC-110-20261216. Proposti cambio giorno abitudini 05/07, gestione errori trasversale e revisione Dashboard ispirata al Wrapped. [Dettagli](PLAN-110.md).

- **DIARY-FUTURE-110 ACTIVE** (16/12/2026, feedback diretto, parafrasi). Consentire domani e settimane future nel diario alimentare iOS, mantenendo il ritorno alla domenica.

- DIARY-WEB-110 ACTIVE (16/12/2026, richiesta diretta). Navigazione futura nel diario web. Eccezione deploy del solo sito confermata direttamente tramite META-01.

- **LOCAL-SYNC-110-20261216 ACTIVE** (16/12/2026, risposta diretta per la 110). "backup no sincronizzazione locale si". Includere sincronizzazione locale, escludere backup automatico 2.7. Restano esportazione manuale e BACKUP-PRIVATE-14.

- IMPLEMENT-110-20261216 ACTIVE (16/12/2026, utente, parafrasi). Procedere in autonomia con il piano approvato dalla sincronizzazione locale. Ridurre i consumi e mostrare il mockup Dashboard prima delle modifiche. Restano IPA-GATE-01 e il divieto di deploy.

- FOOD-PORTIONS-110 ACTIVE (16/12/2026, utente). Pesi medi per pezzo in base alla taglia e al cibo anche sul web. FOOD-PORTIONS-SITE-110 ACTIVE dopo conferma META-01 per pubblicazione della sola pagina, senza modifiche DB.

- D1-USAGE-110 ACTIVE (16/12/2026, utente, parafrasi). Verificare consumo D1, sito, Wrapped e Apple. D1-COST-110 ACTIVE (17/12/2026, conferma diretta "procedi") per pubblicazione ottimizzazioni sito e indice received.

- DELTA-110 ACTIVE (17/12/2026, proposta approvata con "procedi"). Sincronizzazione locale sito e app, versioni, gestione offline e conflitti, monitoraggio. Risparmio da misurare.

- DELTA-NATIVE-110 ACTIVE (conferma diretta DELIVERY-110-20261217) (17/12/2026). Estensione deploy al servizio iPhone.

- DASHBOARD-A-110 ACTIVE (17/12/2026). Scelta diretta "A" dopo confronto delle due anteprime. Per la 110 aggiunta alimento e spesa nelle schede, peso su riga compatta. Superata la disposizione flottante del 7 dicembre.

- DELIVERY-110-20261217 ACTIVE (17/12/2026). Approvazione diretta con "procedi" alla richiesta esplicita di completare il servizio iPhone e produrre IPA 110 dopo il collaudo. Solo esito, aggiornamenti richiesti o blocchi irrisolvibili. Eccezione circoscritta a DELTA-NATIVE-110 e consegna 110.

- WEB-ONLY-20261217 SUPERSEDED (17/12/2026, utente, parafrasi). Sospeso il lavoro iPhone dopo la 110. Proseguire solo sul sito negli ambiti approvati e segnalare eventuali problemi.

- WEB-SUITE-1217 ACTIVE (17/12/2026, utente "fallo tutto"). Solo sito: sincronizzazione, caricamento mirato, errori, dashboard dopo anteprima, desktop, ricerca universale, export intervallo, modifica multipla, calendario, cronologia con annullamento e diagnostica.
- WEB-PUBLISH-1217 ACTIVE (17/12/2026, conferma diretta "Sì, pubblica sul sito dopo i test"). Pubblicazione nuove funzioni web, eccezione a FINAL-CANDIDATE-2026-11-12 e DELIVERY-109-20261216.

- WRAPPED-SPENDING-1217 ACTIVE (17/12/2026). Segnalazione utente, parafrasi. Wrapped web include investimenti nelle spese. Conferma diretta "Sì, correggi e pubblica Wrapped web". Solo filtro Spesa dopo test, eccezione a FINAL-CANDIDATE-2026-11-12 e DELIVERY-109-20261216.

- DYNAMIC-1217 ACTIVE (17/12/2026, utente, parafrasi). Ripresa iPhone, ottimizzazione sito e app, Wrapped dinamico, pausa e navigazione, personalizzazione senza reinstallazione dove possibile. Pubblicazione web dopo test. Nessuna IPA. Conferma diretta "Sì, procedi su entrambi e pubblica il sito". Supera WEB-ONLY-20261217, eccezione web a FINAL-CANDIDATE-2026-11-12 e DELIVERY-109-20261216.
- INTERACTION-1217 ACTIVE (17/12/2026, utente, parafrasi). iPhone. Riepiloghi interattivi in apertura e fine giornata in base ai turni, ironia facoltativa, microanimazioni, Nutrizione senza cambio struttura, feedback copia e conferme di eliminazione stabili. Orari e soglie da valutare. Nessuna IPA.

- REFUND-1218 ACTIVE (18/12/2026). Sito e iPhone, scelta tra risparmi e budget mensile anche per Entrata nella categoria Rimborsi. Utente, 18 dicembre: io per il rimborso voglio poter decidere se mandarlo a risparmi oppure al budget mensile
- REFUND-LIVE-1218 ACTIVE, conferma diretta utente, eccezione a FINAL-CANDIDATE-2026-11-12 e DELIVERY-109-20261216 (18/12/2026). Pubblicare sito e servizio iPhone dopo test e rettificare solo destinazione del rimborso segnalato, senza IPA. Proposta operativa, parafrasi

- SALARY-NET-1218 ACTIVE (18/12/2026). Budget, media netta effettiva dei dodici mesi incluso il corrente, mensilita aggiuntive accreditate incluse, senza normalizzazione ne proiezioni. Solo bugfix e regressioni, invariati movimenti, Analisi, UX e altre regole. Richiesta diretta utente del 18 dicembre, parafrasi senza dati personali
- SALARY-LIVE-1218 ACTIVE, conferma diretta del mese e della pubblicazione dopo test, eccezione a FINAL-CANDIDATE-2026-11-12 e DELIVERY-109-20261216 (18/12/2026). Pubblicare la sola correzione di calcolo sui due servizi dopo test. Riconciliare la quota documentata solo previa conferma della data di accredito, senza cambiare movimenti o cedolini. Proposta operativa

- DAILY-CLARIFICATION-1218 ACTIVE (18/12/2026, utente, parafrasi). Confermati entrambi i popup di inizio e fine giornata, distinti dal diario automatico. Cambio giorno comune a tutte le abitudini da riesaminare, orari non definitivi. Rinviate statistiche abitudini per turno, una spunta mancante non prova un mancato completamento. Richiesta proposta visiva per Attivita.

- HABIT-DAY-1218 ACTIVE (18/12/2026). Cambio globale di tutte le abitudini alle 05 anche riposo e ferie, alle 07 dopo notte. Statistiche abitudini e turni e ricerca universale rinviate fino a richiesta. Mockup Attivita 111 respinto. Proporre alternativa minimale con meno tocchi. Utente in chat, parafrasi e citazione: i want it to be super minimal and require as less clicks as possible
- HABIT-LIVE-1218 ACTIVE, conferma diretta dopo test, eccezione a FINAL-CANDIDATE-2026-11-12 e DELIVERY-109-20261216 (18/12/2026). Pubblicare solo supporto giorno abitudini su sito e servizio iPhone dopo test. Nessuna IPA. Proposta operativa

- ANALYSIS-RECEIPTS-1218 ACTIVE, conferma diretta utente, eccezione a SALARY-NET-1218, FINAL-CANDIDATE-2026-11-12 e DELIVERY-109-20261216 (18/12/2026). Analisi: competenza separata da cassa. Mostrare mese corrente in Entrate e uscite, distinguere aggiuntive e base ancora da ricevere. Budget e regole del ritmo invariati. Pubblicazione solo calcolo dopo test, nessuna IPA. Utente in chat, parafrasi e proposta operativa

- PARITY-1221 ACTIVE, 21 dicembre 2026. Task locale, parità Mg/K, Finanza, componenti e PDF design sito. Nessun deploy o IPA. META-02 precedente SUPERSEDED dopo conferma esplicita «Sempre, push solo su autorizzazione».
- LAB-1221 ACTIVE, 21 dicembre 2026. Task locale una tantum del cliente, parafrasi. Mock separato con 19 riferimenti di design da provare, senza pubblicazione.
- SITE-COPY-1221 ACTIVE, 21 dicembre 2026. Precisazione utente di LAB-1221, parafrasi. Adattare una copia del sito attuale. Il prototipo autonomo non soddisfa la richiesta.
- PARITY-PILOT-1221 ACTIVE, 21 dicembre 2026. Parafrasi utente. Parità web/iPhone aperta fino a prova simulatore, preservare dati e permessi. Pilota JS a moduli e CSS nativo per responsabilità, documentare e misurare, Finanza e UI. Nessun push, workflow remoto, deploy o IPA senza autorizzazione. Carousel una tantum soltanto dopo deploy verificato, limitato a ciò che è uscito.

- PROGRESS-1222 ACTIVE, 22 dicembre 2026. Parafrasi utente. LifeOS. In ogni aggiornamento indicare il punto raggiunto, cosa resta aperto e il prossimo passo concreto del piano.

- LOCAL-CONTINUE-1222 ACTIVE, 22 dicembre 2026. Parafrasi utente. Task LifeOS. Proseguire in autonomia dove possibile in locale. Restano i vincoli su push, workflow remoto, deploy, IPA e dati reali.

- WEB-DESIGN-COMPARE-1222 ACTIVE, 22 dicembre 2026. Parafrasi utente con conferma esplicita di GSAP e Looseleaf. Preferenze per la prova sul sito LifeOS. Contrasto Impeccable, GSAP in ingresso, Tegaki più veloce. Valutare dove applicare Liquid Glass, Looseleaf, Pixelcore e Canvas UI con luce legata al colore scelto. Rendere comprensibili gli altri effetti. Nessuna approvazione di pubblicazione.

- SITE-EFFECTS-1222 ACTIVE, 22 dicembre 2026. Parafrasi utente. Richiesta di pubblicazione puntuale sul solo sito lifeos. Vetro solo sugli elementi flottanti, contrasto, pixel e Tegaki. Nessuna autorizzazione per pubblicare altre modifiche locali, workflow, dati, app o IPA.

- DOT-QUOTA-1226 ACTIVE, 26 dicembre 2026. Chat utente: quota settimanale resettata, Codex solo se il risparmio di tempo giustifica il consumo; preferire Dot direttamente e sottoagenti Dot per task disgiunti. Proseguire in autonomia sui lavori reversibili mentre manca feedback. Supera il divieto temporaneo del 25 dicembre (quota 2%), senza autorizzare push/deploy/IPA o dati reali.

- SEMANTIC-COLORS-1226 ACTIVE, 26 dicembre 2026 08:35. Utente rifiuta l'accento grafite/blu: base neutra, colori solo per significati (entrate/spese, turni, stati, priorità), mai decorazione generica. Non chiedere palette globale; i segnali mantengono testo o glifo comprensibile anche senza colore. Nessun deploy autorizzato.
