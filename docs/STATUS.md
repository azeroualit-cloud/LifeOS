# LifeOS — stato corrente

**6 dicembre 22:00 — colore utile in tutte le pagine (Nas «do all pages»):** Finanza: Budget rimanente verde/ambra/rosso (data-state su .fo-budget), linea Ritmo verde se sotto, rossa se sopra; Attività: liste con voci aperte in ambra, Scaduto rosso, Oggi ambra; Avvisi: interruttori accesi verdi; Admin: controlli con problemi ambra, a posto verdi; Nutrizione: anello calorie verde (ambra se oltre), macro blu/giallo/magenta ovunque; Statistiche: mini grafici con i colori di sezione. Bloom invariato (niente che chieda attenzione).

**6 dicembre 21:40 — sito, colore come utilità (Nas):** ciò che chiede attenzione è colorato: avvisi in ambra, conteggi Da fare/Abitudini ambra (verde se fatte), Finanza in Dashboard verde/ambra/rosso secondo il ritmo di spesa (data-state), calorie verdi (ambra oltre +10%), voce attiva del menu col colore della sezione (palette app), logo di nuovo indaco.

**6 dicembre 21:30 — sito, Calendario compatto + Statistiche (richiesta Nas):** mese 2/3 e agenda del giorno sempre a destra (1/3, fissa; se il mese non contiene oggi si apre sul giorno 1), celle alte 64 px con turno attaccato al numero e cella tinta del colore del turno; Statistiche: «Metti a confronto» e «Ultime» affiancati sopra 1500 px.

**6 dicembre (notte) — sito, profondità + correzioni (Nas: «ok, top»):** nello strato premium100: fondo #0b0c0e, schede con sfumatura, filo di luce in alto e ombre morbide, hover che solleva; Calendario: turni colorati e leggibili (griglia e pannello a destra); Dashboard: barre macro colorate (proteine blu, carbo giallo, grassi magenta), niente buco prima di Grassi; Statistiche: colori dei tipi evento e ST_COLORS tornano a categoria (prima erano grigi da neutral-hex), binario scuro, schede su 2-3 colonne sopra 1500 px.
**6 dicembre (sera) — sito, stile PREMIUM-100 (Nas: «applica», da pubblicare):** lo stile D (Apple HIG, commit 87e652e) è stato bocciato («non è premium») e tolto. Nuovo strato `web/premium100/premium100.css`, iniettato in fondo con `python3 web/inject-premium100.py` (dopo ux100). Solo tema scuro. Misure da Linear/Vercel/Raycast: fondo #08090a, schede #0f1011 con filo 1px #ffffff12, raggio 10, testo #f7f8f8/#d0d6e0/#8a8f98/#62666d, pesi 500-600, pulsanti d'azione rettangolari 32 px raggio 6, una sola azione piena bianca, barre sottili neutre. Regola colore di Nas (6/12 19:01): colore SOLO dove distingue dati (gruppi stipendio e mappa Finanza, macro, turni, grafici a categorie) o stato (entrate verdi); tutto il resto neutro, barra laterale compresa. Palette a categorie scura validata (skill dataviz): #338ced, #e76624, #00a888, #d28e05, #e24d8b, #0aac23, #9887ef, #eb6263; turni come l'app (LifeOSShiftPalette). Uscite neutre, entrate verdi. Font Inter incorporato. Foto in /mnt/project-files/pagine-100/stile-sito/.

**5 dicembre (notte) — sito, + per pagina e sidebar retratta (non pubblicato):** il + in alto a destra apre l'aggiunta della pagina: Nutrizione = aggiungi alimento, Bloom = nuovo elemento, Finanza/Movimenti = nuovo movimento, Calendario = nuovo evento, Attività = nuova attività, Budget/Piani = nuovo piano; Dashboard, Analisi, Avvisi, Statistiche, Admin, Guida = nessun +. Sidebar desktop retratta di default (64 px, solo icone, tooltip), si apre col bottone in basso o cliccando sul fondo; scelta salvata in localStorage `lifeos-sidebar`. Strato `lifeos-fabside101` in `web/app.html`, worker.mjs rigenerato. Telefono invariato. Verificato con Playwright (etichetta + e apertura di popup Nutrizione/Bloom, larghezza 64/224, reload, telefono).

**5 dicembre (sera) — sito Calendario, «Altro…» spostato (non pubblicato):** il tasto «Altro…» (dettagli/note/campi degli eventi personali del giorno) è passato dal pannello del giorno alla riga «Dipingi eventi», accanto ai pennelli; apre lo stesso popup, sul giorno selezionato (o oggi). Così la riga non resta mai vuota. Ramo `claude/project-thread-1f0byj`.

**5 dicembre — pubblicazione Nutrizione/avvisi (pubblicata 18:48 UTC, versione 2f5f2b77-601f-43ac-96ef-6c4527447052, rollback ed2f7410):** codex/revision77 0460098 non conteneva il sito online (47f5fc2): unione su `claude/project-thread-1f0byj`. Corretti l'aggancio dell'handler `scheduled` in `web/make-worker-release.py` per il bundle esportato e il test avvisi su Windows. Test avvisi 12/12, stipendi e competenza ok, dry-run ok. Pubblicata su «pubblica» di Nas; cron `7 * * * *`, primo giro 19:07 UTC ok senza errori. Controlli dietro login Google ancora da fare.

**5 dicembre — entrate per mese (non pubblicato):** nei mesi senza cedolino lo stipendio da accredito veniva scartato e sommato come 0. Correzione in `web/make-worker-release.py` (SALARY-INCOME-2026-12-05): conta una volta nel mese di competenza (accredito nei giorni 1–15 = mese precedente: l'utente li riceve il 9, 10 o 11). Test `salary-income.test.mjs` (2/2) e `salary-mode.test.mjs` (4/4) sul file di rilascio con dati sintetici; dati reali non letti.

**5 dicembre — sito, correzioni su richiesta (non pubblicate):** ramo `claude/project-thread-pa0leq` da 275626e. Ritmo di spesa solo su spese libere; mappa stipendio con tutte le voci (area minima 2,2%) ed etichetta al passaggio del mouse; pagine a tutta larghezza. Verificato in locale con dati finti (1920, 1280, 375 px); Bloom non verificato; nessun deploy, accettazione aperta.

**19 novembre — sito web, incremento locale (nessun deploy, nessuna IPA):** layer grafico web v2, sezione Admin (stato e spazio D1, backup JSON completo, export CSV movimenti) e analisi Finanza estesa (trend 3/6/12 mesi per categoria, tasso di risparmio, storico movimenti con ricerca e CSV). Worker: nuovi metodi di sola lettura `getAdminStatus` e `getAdminExport` (tabelle validate su sqlite_master), nessun nuovo binding. Verifica locale: `tests/interface.mjs` e nuovo `tests/admin-analysis.mjs` passati con Chrome (320–1600 px, nessun overflow, export scaricati e controllati); `task-retention` passato; `activity-agenda-63` fallisce già sul sorgente precedente perché legge `manual/build-63/worker.js`, assente. Non verificato sul Worker live né su D1 reale. Editor catalogo alimenti e Bloom web NON fatti: richiedono sync dall'app (catalogo e Bloom sono locali) e quindi IPA. Vedi WEB-REVAMP-2026-11-19 nel registro.

**Run avviato:** [43684175590](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43684175590) sul commit `74c95d0aa60d5185a95510cf8c54b2c067582516` (solo scheda selezionata montata, stato Dipingi turni nel router). Gate invariato: 5 compatti, 14 regressioni, suite restante, 4 Release, IPA90 solo a gate verdi. Esito da acquisire; nessun polling; nessuna IPA90, nessun deploy backend.

**Correzione successiva (15 novembre):** contenitore che monta soltanto la scheda selezionata, con lo stato di Dipingi turni nel router (`NativeSixTabBar.swift`, `CalendarScreen.swift`, `App.swift`). Non compilato né provato in locale; esito CI da acquisire. Nessuna IPA90, nessun deploy backend.

**Esito run 43681244774 (commit `014a4b9`, contenitore SwiftUI puro):** fallito al passo dei 5 casi compatti, 4 passati e 1 fallito (`testSixVisibleTabsPreserveCalendarFinanceAndDashboardStacks`, riga 60: «Multiple matching elements found» per il pulsante «Mese successivo»). La compilazione passa. Causa probabile, non provata: le schede nascoste restano montate (necessario per conservare stato di Calendario e Finanza) e `.accessibilityHidden(true)` non le esclude dall'albero di accessibilità attraverso i NavigationStack, quindi il Calendario nascosto duplica il pulsante. Le 14 regressioni principali non sono state eseguite perché la pipeline si ferma al preflight; release-launches, package90 e publish90 saltati. Nessuna IPA90, nessun deploy backend.

**Run avviato:** [43681244774](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43681244774) sul commit `014a4b96fb6be0b7d16d49acd0baaa91fdf3e1fc` (contenitore SwiftUI puro, `IPA90-SWIFTUI-CONTAINER-2026-11-15`). Gate invariato: 5 compatti, 14 regressioni, suite restante, 4 Release, IPA90 solo a gate verdi. Esito ancora da acquisire; nessun polling attivo; nessuna IPA90 prodotta, nessun deploy backend.

**15 novembre, esito del run 43651934566:** fallito sul commit `64b31355cebe3297cb09df2f48d5bf6a8804a42b` al passo delle 14 regressioni (11 fallite, 3 passate); release-launches, package90 e publish90 saltati. Fallite: 4 scroll Bloom e 2 safe area Bloom, 2 scroll Calendario (timeout query), 1 Finanza (`finance-scroll` assente), 2 Nutrizione (righe 99 e 155). Build 89 con TabView nativa passava le stesse prove. Correzione in corso su richiesta utente: contenitore SwiftUI puro (`IPA90-SWIFTUI-CONTAINER-2026-11-15`), non compilato né provato in locale; nessuna IPA90 prodotta, nessun deploy backend.

**15 novembre — verifica avviata:** [43651934566](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43651934566), sorgente `64b31355cebe3297cb09df2f48d5bf6a8804a42b`. Solo ottimizzazione del test geometrico: asserzioni e timeout invariati, prodotto invariato rispetto a c64430e. Prima 5 UI compatti puliti dopo timeout/riavvio del runner, poi 14 regressioni, restante suite, 4 Release e IPA90 soltanto a gate verdi. Esito ancora da acquisire. Utente monitora; nessun polling attivo. Nessuna nuova IPA verificata, nessun deploy backend. Il precedente tentativo di push/dispatch era rimasto ineseguito per limite temporaneo del revisore automatico; ripresa ora riuscita.

## Run 43628175869 analizzato — 14 novembre 2026

Commit provato `c64430e7fbc71e80b47d7bd1c5a46d284cd67e59`. Compilazione passata. Riepilogo xcresult: **4/5 passati, 1 fallito per timeout**; non accettare il successivo messaggio testuale «passed» del caso da 217,7 s: il limite di 180 s è stato superato e il risultato resta fallito. Passati stack Dashboard/Calendario/Finanza e i due controlli hit-region normali/grandi. Il caso grande percorre tutte le sei destinazioni e ripristina la barra dopo tastiera, ma termina oltre il limite. Il catalogo ha una prima terminazione app fallita dopo il timeout e passa dopo riavvio automatico del runner Xcode: non è una nuova asserzione catalogo fallita, né un'esecuzione pulita da presentare senza caveat.

Diagnosi indipendente: avvio 24 s, geometria iniziale 19 s, sei cambi con geometria completa 107 s, apertura tastiera 17 s, lookup/tap chiudi 24 s, ripristino/geometria 26 s. Nessuna evidenza in questa prova di stallo permanente; il test continua a progredire. Corretto soltanto il test: un rettangolo app per verifica e un rettangolo per pulsante, invece di 48 letture AX live ripetute per helper. Ora 7 letture/helper, 56 invece di 384 negli otto passaggi del caso grande. Ogni asserzione, gesto, caso e timeout restano invariati. Nessun nuovo sorgente prodotto modificato rispetto a c64430e. Risparmio atteso, non ancora verificato al simulatore.

Artefatti diagnostica 14128102976, evidenze 14127593883. Quattordici regressioni principali, restante suite, quattro Release e IPA non eseguiti. Nuova verifica compatta pulita necessaria dopo timeout/riavvio e modifica dell'helper geometrico condiviso, prima delle fasi successive; niente suite lunga ripetuta alla cieca. Gate invariato, zero riuso opaco dei risultati. Sette test locali del gate passati, diff controllato. Nessuna IPA90 prodotta, nessun deploy backend. Prove fisiche e accettazione aperte.

---
Checkpoint precedenti sostituiti dallo stato sopra:

**Verifica avviata:** [43628175869](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43628175869), sorgente `c64430e7fbc71e80b47d7bd1c5a46d284cd67e59`. Esito runtime ancora da acquisire. Cinque UI compatti, quattordici regressioni principali, restante suite e quattro Release; IPA90 autorizzata soltanto dopo tutti i gate verdi. Nessun risultato precedente riutilizzato dopo le modifiche. Monitoraggio lasciato all’utente; nessuna attesa CI attiva.


## Diagnosi del run 43623029267 — 14 novembre 2026

Sorgente provato: `0de02872e459f4cb3cfe56684ed83d1cd8d66941`. Compilazione passata, preflight compatto 2/5 UI passati e 3 falliti; quattordici regressioni principali, suite restante, quattro avvii Release e IPA non eseguiti. Artefatti: diagnostica 14125792401, evidenze 14125637973.

Passati catalogo Integratori/ricerca e tutti i 18 tap normali (centro, icona, didascalia delle sei destinazioni). Anche i sei centri con testo grande passano prima del fallimento della query Image. La navigazione normale supera Calendario diretto/palette, Salute, conservazione palette e mese Finanza; fallisce Calendario aperto dalla Dashboard (linea 73). La gerarchia 8EFAC26D mostra ancora dashboard-scroll e Dashboard selezionata. La radice memorizzata conteneva NavigationStack costruito fuori dall'host osservante: estratto NativeDashboardStack con propria osservazione del router e percorso, senza ripubblicare il contenuto di ogni tab.

Due ulteriori errori dei test: query Image figlia assente nel pulsante icon-only grande; controllo immediato isSelected dopo tap Salute. Il primo viene allineato al centro dell'icona visibile (coincide col centro pulsante); il secondo usa attesa condizionata del medesimo tap nativo, senza retry, con diagnostica se la selezione non arriva. Questo non dimostra ancora che il tap grande funzioni: il nuovo run deve confermarlo. Le verifiche di contenuto e conservazione stack restano obbligatorie.

Due sottoagenti hanno separato diagnosi contenitori ed evidenze/test. Correzione nel perimetro funzionale già approvato. Nessun aumento dei timeout di blocco calendario, nessun riuso dei risultati precedenti dopo modifica prodotto, nessun deploy backend e nessuna IPA90 prodotta. Prossimo gate invariato: 5 compatti, 14 regressioni, restante suite, 4 Release, poi IPA autorizzata solo se tutto passa.

Aggiornamento dopo esame del video grande: l'ultimo fotogramma resta su Attività dopo il tap Salute; non è dimostrato un semplice ritardo. La nuova attesa resta una verifica rigorosa, senza secondo tap. Si prova una singola variabile del prodotto: disattivare la reazione interattiva del vetro dell'intera barra, mantenendo Liquid Glass e le azioni dei sei pulsanti. È un'ipotesi di interferenza nei gesti da discriminare, non una causa già dimostrata. La documentazione Apple ammette vetro interattivo sui contenitori: non si dichiara l'API usata scorrettamente ([WWDC25, Build a SwiftUI app with the new design](https://developer.apple.com/videos/play/wwdc2025/323/)). Traccia dei tap solo nelle fixture DEBUG per distinguere mancata azione da cambio/reset del router. Il prossimo risultato deve confermare attivazione con tap nativo e contenuto, oltre allo stack Dashboard.

---
Cronologia precedente (stati sostituiti dal checkpoint sopra):

**Nuovo run dopo revisione indipendente:** [43623029267](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43623029267), sorgente `0de0287`. Prima cinque controlli compatti sulle sei voci e quattordici regressioni sul principale (tutti i dodici fallimenti precedenti più due probe Bloom); solo dopo suite restante, quattro Release e produzione IPA90. Tre sottoagenti hanno revisionato architettura, evidenze e gate. Correzioni e controlli locali passati; risultato runtime ancora da acquisire. Nessuna IPA90 verificata, nessun deploy backend. Monitoraggio affidato all’utente come richiesto.

**Revisione indipendente del 14 novembre completata prima del nuovo run.** Tre sottoagenti hanno controllato contenitori, evidenze UI e pipeline. Ultimo run 43618379858: compilazione e 2/3 mirati verdi; il primo tap Calendario non attivava la destinazione. Hit area rettangolare applicata dopo lo sfondo; corretta anche l’invalidazione degli aggiornamenti ambiente accodati. Nuovi test verificano centro, icona e didascalia di tutte le sei voci. Pipeline ripulita dal riuso obsoleto: 5 mirati compatti e 14 regressioni sul principale prima della suite restante, poi quattro Release e IPA solo a gate verdi. Sette test locali del gate, otto del selettore, verifica dei 19 selettori reali e diff passati. La correzione runtime resta da provare; nessuna IPA90 prodotta.

Revisione 14 novembre: animazioni censite dall’agente, tempi condivisi e Reduce Motion migliorati; transizioni cancellabili. Correzione contenitori approvata: contenuto stabile, aggiornamenti solo quando cambiano preferenze pubbliche. Finanza/calendario e Bloom richiedono nuova verifica. Il prodotto cambia: nessun riuso dei due precedenti UI. Pipeline90 torna a tre casi mirati nuovi, suite restante, quattro Release e packaging solo a gate verdi. Nessuna IPA ancora prodotta.

**Recupero singolo avviato — 13 novembre 2026:** [run 43522275345](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43522275345), sorgente `47cc00e`. Codice applicativo identico ad `aa3fb83`: due UI passati conservati con verifica di immutabilità, solo il test Bloom riparato da eseguire. Poi suite restante senza ripetere i tre casi coperti, quattro avvii Release e IPA 90 soltanto a gate superati. Esito del recupero ancora da acquisire; nessun monitoraggio attivo, come richiesto dall’utente. Nessuna IPA 90 ancora verificata o distribuita; nessun deploy backend.

**Recupero del solo test rimasto — 13 novembre 2026.** Il run 43506535087 su `aa3fb83` ha superato compilazione, navigazione/stati e ricerca catalogo con tastiera. Rimaneva solo il selettore Bloom: la X «chiudi» è un ramo fratello del campo. Corretto il test a livello app, senza modificare il prodotto. Il nuovo gate conserva i due risultati validi dopo confronto rigoroso di prodotto, assemblaggio e test; esegue un solo UI compatto, poi le prove restanti saltando tutti e tre i casi coperti. Provenienza distinta: due conservati e uno nuovo. Sei test locali del gate e verifica delle evidenze reali passati. Nessuna IPA 90 ancora prodotta; nessun deploy backend.

**Run43506535087,sorgenteaa3fb83:catalogo corretto.** Compilazione e2/3UI mirati passati(navigazione/stati,catalogo con tastiera/ricerca),unico errore neltestBloom:querycercavaX chiudi dentroSearchField,ma gerarchia9C90D51B mostra ramo fratello. Corretto solo iltest a queryesatta«chiudi» nell’app con attesa barra interattiva. Codiceapp/risorse/configurazione invariati rispettoaa3fb83. Preparato riuso dei2casi passati,recupero delsoloUIrimasto,poi restante suite/Release/IPA gated. Nessunasuite lunga è stataeseguita nei2tentativi90;nessunaIPA90prodotta,nessundeploybackend.

**Nuovo tentativo90 avviato:** [run43506535087](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43506535087),sorgente`aa3fb83`. Raffinata la stessa correzione approvata:solo ambiente pubblico esplicito tra host,invariatiwrapper e modello;testX Bloom ora usa label«chiudi» dalSearchField osservato. Prima3UI compatti,restante suite/4Release/IPA solo se passano. Nessun risultato runtime nuovo ancora acquisito. Utente monitora,nessunpollingattivo;nessunaIPA90ancora prodotta/verificata,nessundeploybackend.

**Diagnosi43499809697,sorgente1a71b95:** compilazione passata;preflight compatto1/3UIpassati,2falliti;restante suite,Release eIPA non eseguiti. TestBloom aveva selezionatoCategorie:gerarchia delrun43474910142dimostraX nativa label«chiudi» dentroSearchField;ora query precisa,nessun selettore geometrico. Catalogo ancora si chiude:video mostra caret nelcampo poi dismiss,escluso tapfuori. Correzione giàautorizzata raffinata con un solo cambiamento discriminante:eliminata copia integraleEnvironmentValues tra host,trasferite solo preferenze pubbliche esplicite;wrapperstabile e observer tastiera invariati. Verifica runtime ancora necessaria. NessunaIPAprodotta,nessundeploy.

**PipelineIPA90 avviata13novembre2026:** [run43499809697](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43499809697),sorgente`1a71b95`,versione0.10.28build90. Prima3UI mirati compatti,suite restante sulprincipale,4avviiRelease,poi confezionamento/verifica/pubblicazioneautomatici solo se tuttiigatespassano. Correzione catalogo approvata e implementata,non ancora verificata alruntime. Utente monitora:nessunpollingattivo,nessunaltraesecuzione da avviare prima di analizzare questa. Nessuna nuovaIPA ancora verificata/distribuita;ultima89confermata. Nessun deploybackend.

**Candidato0.10.28build90 pronto per avvio pipeline:** correzione radice stabile applicata e autorizzata,regressione catalogo verifica permanenza ricerca dopo tastiera. Workflow manuale lifeos-candidate90:3UIprima sulcompatto,restante suite sulprincipale senza ripetere quei3casi,4avviiRelease dopo suite,poi confezionamento e pubblicazione solo con provecomplete sulmedesimoSHA/run/tentativo. Controlli statici autorizzazioni,partizione positiva/negativa,dipendenzeYAML ePython passati;verifica iOSancora da eseguire. Nessun deploybackend;ultimaIPA distribuita89 invariata.

**Correzione eIPA approvate13novembre2026:** utente«confermo». Radici hosting stabili implementate,aggiornamento contenuto/ambiente tramite modello osservabile accodato sulmainthread senza riassegnare rootView. Testcatalogo rafforzato dopo comparsa tastiera. Versione candidata0.10.28build90(app+widget). Pipeline produzione in preparazione:3UI mirati prima,suite restante senza ripeterli,4avviiRelease,confezionamento/verifica/pubblicazione soltanto dopo esito positivo sul medesimoSHA. Nessun nuovo consensoIPA/correzione da richiedere. Nessun deploybackend.

**Nuova IPA autorizzata13novembre2026:** richiesta «produci l’ipa»,IPA-DELIVERY-2026-11-13. Produzione non avviata:regressione catalogo/tastiera riprodotta nel43474910142;proposta riparazione radici stabili ancora PENDING_APPROVAL DEV02. Workflowfinal89 accetta solo il vecchio candidato,non le modifiche correnti. Nessuna nuova conferma IPA da richiedere;resta soltanto approvazione correzione prodotto e poi prove pertinenti/confezionamento verificato. Nessun deploy backend.

**Run43474910142 fallito,sorgente8e17d1c:** compilazione e3unitari policy passati;UIstati/navigazione passata,2UI fallite(totale4/6). Bloom cerca Annulla ma il runtime mostraX: adattato solo test al controllo visibile accanto al campo. Regressione prodotto riprodotta: tap ricerca catalogo → tastiera → foglio catalogo scompare,restano campi quickentry. Correlazione forte con riassegnazione host.rootView su aggiornamento keyboardVisible. Proposta concreta:radici hosting stabili,aggiornamenti tramite modello SwiftUIosservabile senza riassegnare rootView;ambiente/tema/stati conservati. Approvazione DEV02 richiesta,in attesa;nessuna modifica prodotto per questo difetto ancora applicata,nessun nuovo run. Nessuna IPA/deploy.

**Verifica sei voci avviata:** [run43474910142](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43474910142),sorgente`8e17d1c`,simulatore compatto,3unitari+3UI selezionati. Nuova barra e128esclusioni implementate,esito e nuove catture ancora da acquisire. Utente monitora:non attendere/ripetere run alla cieca. Catalogo1000 già passato(2unitari+1UI su20f604a). Nessuna IPA/deploy.

**Implementato13novembre2026,da verificare in CI:** barra Liquid Glass con tutte sei le voci sempre visibili nell’ordine Dashboard/Attività/Salute/Bloom/Finanza/Calendario,senzaAltro. Stack creati su richiesta e conservati tramiteUIHostingController,ambiente SwiftUI e lifecycle inoltrati;barra nascosta con tastiera e ripristinata alla chiusura;target44pt e selezione accessibile. Filtrati128prodotti Coop alcolici/liqueur espliciti dal solo catalogo pubblico,30cocktail conservati,storico/personali invariati. Test mirati preparati:3unitari policy+2UI navigazione compatta/testo grande+tastiera+1UI catalogo come regressione della nuova gerarchia. Nessuna nuova IPA/deploy.

**Conferma e nuovo incremento13novembre2026:** utente conferma sei voci Liquid Glass sempre visibili,senzaAltro:Dashboard/Attività/Salute/Bloom/Finanza/Calendario. Conferma cocktail da discoteca mantenuti, alcolici supermercato esclusi. Policy pubblica preparata:128Coop esclusi,30cocktail conservati,storico/personali invariati;aceti/softdrink non esclusi con semplici sottostringhe. Barra nuova in implementazione,verifica mirata da avviare. Catalogo1000 su20f604a verificato nel43448734353:2unitari+1UI passati,catture ispezionate. Nessuna IPA/deploy.

**Checkpoint 13 novembre 2026:** recupero43446654736 su57a23af passato (1unitario+1UI, zero fallimenti), conservati21casi del run precedente. Catalogo aggiuntivo1000prodotti/39marchi implementato su20f604a, controlli locali7importer+8selettore e validatori passati. [Nuova verifica mirata catalog-expansion](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43448734353) avviata:2unitari+1UI selezionati, esito/catture ancora da acquisire. Nessuna attesa attiva CI: monitoraggio all’utente. Nessuna IPA/deploy. Esclusione nuovi import applicata; rimozione alcolici preesistenti pendente confermaMETA01. Ultima IPA89 non include TDEE aggiornato né questi incrementi.

**Catalogo ampliato — 13 novembre 2026:** 1000 formulazioni aggiuntive di39marchi da Open Food Facts, separate dalle23schede ufficiali italiane. Dati collaborativi dichiarati nell’interfaccia, fonte prodotto e licenzaODbL visibili. Screening ingredienti/categorie esclude nuove voci alcol/vino/maiale, carne o gelatina di origine incerta e creatina; non certifica halal. Nessun duplicato di barcode con i cataloghi ufficiali;916basi g e84ml. Validazioni locali passate, nuova verifica iOS catalog-expansion da avviare. Recupero soli2test precedenti:43446654736,57a23af;21casi precedenti già passati, esito recupero non acquisito. Nessuna IPA/deploy. Rimozione anche degli alcolici esistenti: conferma META01 pendente.

**Diagnosi run 43440966964:** compilazione passata;18 unitari (17 passati,1 fallito) e5 UI (4 passati,1 fallito). Entrambi i fallimenti nei test: fixture Caffè con codifica errata; test capsule/polvere non riselezionava Integratori dopo riapertura. Corrette solo fixture e selezione;21 casi passati conservati. Catture reali di schede, marche, navigazione e widget ispezionate. Recupero dei soli2 casi preparato. Nuovo target utente: circa1000 formulazioni note, esclusione nuove voci alcol/vino/maiale; rimozione alcolici esistenti in attesa conferma META-01. Nessuna nuova IPA/deploy.

**Incremento 13 novembre 2026 — implementato, verifica iOS avviata.** Scheda Integratori separata da Tutti/Personali (incluse 32 voci Coop riclassificate con base g/ml conservata); 23 formulazioni ufficiali italiane Milka/Pepsi/Mulino Bianco/Kinder/Nutella; ricerca indicizzata per nome/marca/alias e codice a barre esatto. Calendario e Finanza nella barra nativa: Dashboard, Calendario, Finanza, Salute, Altro → Attività/Bloom. Icona turni calendar.badge.clock. Validazioni locali cataloghi e 8 test selettore passati; compilazione/UI e catture ancora da verificare. [Run mirato 43440966964](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43440966964), sorgente `e16e83c`. Monitoraggio lasciato all’utente su sua richiesta; non rilanciare prima di analizzare questo esito. Nessuna nuova IPA/deploy. Widget: diagnosi installazione in attesa del messaggio di stato; AlarmKit fisico non provato. Dettagli: [INCREMENT-2026-11-13.md](INCREMENT-2026-11-13.md).

**TDEE aggiornato e verificato — 12 novembre 2026.** [Run 43257504280](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43257504280), sorgente `b513c95`: compilazione, **23 unitari e 2 UI passati**, zero fallimenti/saltati. Verificate due sole pesate a un giorno di distanza, storico corto, ancoraggio a ultima pesata vecchia, esclusione dati oltre la finestra/futuri, copertura calorie e resistenza a una singola pesata anomala. Catture Salute e scenario ispezionate. Finestra: 14 giorni prima dell’ultima pesata, inclusa anche se oggi; nessun minimo arbitrario di numero/durata/confronti. Due date distinte necessarie per misurare variazione; copertura calorie 90% conservata. Modifica nel codice, **non nell’IPA 89 installata**; nuova IPA non richiesta. Nessun deploy.


**Verifica TDEE:** [run 43257504280](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43257504280), sorgente `b513c95`, unitari NativeHealthTests e due flussi UI Salute/Dashboard. Il tentativo 43257386480 è stato cancellato prima di acquisire risultati, sostituito per rendere esplicita la provenienza della media scenario quando manca quella recente. Nessuna nuova IPA/deploy.


**Modifica TDEE richiesta il 12 novembre:** finestra di 14 giorni a ritroso dall’ultima pesata, inclusa anche se odierna; rimossi minimi arbitrari di pesate, durata e confronti. Due date distinte necessarie per misurare variazione; copertura calorie 90% conservata. Nessun blocco TDEE per pesata vecchia o assenza di introito nella settimana corrente: per lo scenario si usa la media di calibrazione se manca quella recente; la protezione esistente sulle proiezioni da baseline vecchia resta. Implementazione e test preparati; verifica mirata tdee-review da eseguire. IPA 89 pubblicata invariata, nessuna nuova IPA/deploy autorizzati.


**IPA 0.10.27 build 89 pubblicata e verificata — 12 novembre 2026.** [Scarica IPA](https://github.com/azeroualit-cloud/LifeOS/releases/download/ios-0.10.27-build89/LifeOS-89.ipa) · [Produzione riuscita](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43252634146). Sorgente `62533a1afb3295d70aad305339eacfd5d0554ec1`. Scaricato il file pubblico e verificati checksum `3932dda37cc8d65a0dfb4d21a084ae6a626861487f41a25e870b86fca52a4974`, versione/build di app e widget iPhone arm64, compatibilità import di avvio e presenza di 2.893 alimenti Coop e sette integratori con marca. Riutilizzate le 405 prove aggregate e i quattro avvii Release sul medesimo prodotto; nessun test ripetuto. Nessun deploy backend. IPA da firmare con Signulous; installazione conservando dati, prove fisiche e accettazione restano aperte. Le note sottostanti sono cronologia.


**Produzione IPA avviata — 12 novembre 2026:** [run 43252634146](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43252634146), sorgente `62533a1`, versione 0.10.27 build 89. Richiesta IPA-DELIVERY-2026-11-12. Controllo identità candidato e prove concluse, archivio iPhone, verifica pacchetto e pubblicazione; nessun test ripetuto, nessun deploy backend. Pubblicazione ancora da verificare.


**IPA richiesta esplicitamente il 12 novembre 2026:** autorizzati confezionamento, verifica e pubblicazione della 0.10.27 build 89 sul candidato verificato, senza ripetere test già conclusi. Workflow manuale lifeos-package-final89 con controllo identità prodotto e prove precedenti. Nessun deploy backend. Le precedenti note “nessuna IPA” descrivono lo stato prima della richiesta.


**Candidato finale verificato senza IPA — 12 novembre 2026.** Prodotto `8ac2d4f`; sorgente dei test corretti `f901529`. Il run 43232065358 ha completato 405 test: 403 passati e due errori UI. Il [recupero mirato 43249620310](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43249620310) ha superato entrambi i casi, senza ripetere i 403 test passati né i quattro avvii Release già verdi. Copertura aggregata: **405/405 casi verificati**, non una nuova suite monolitica. Modificati soltanto test e selezione CI; codice/risorse/configurazione dell’app invariati. Catture finali ispezionate. **Nessuna IPA e nessun deploy backend.** Restano revisione utente, prove fisiche, parità dei dati personali e accettazione. Dettagli: [FINAL-CANDIDATE-2026-11-12.md](FINAL-CANDIDATE-2026-11-12.md). Le note sottostanti sono cronologia.


**Verifica mirata avviata:** [43249620310](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43249620310), sorgente test `f901529`, solo macro decimali e annullamento File Bloom. Prodotto invariato rispetto a `8ac2d4f`; 403 test già passati e quattro avvii Release non ripetuti. Video originale: File cambia cartella e posizione del controllo Annulla mentre XCTest lo risolve. Attesa della Libreria interattiva da verificare, non ancora dimostrata.


**Ripresa 12 novembre — run 43232065358 analizzato:** 299 unitari + 11 UI preflight passati; restante suite 93/95 UI passati, 2 falliti, zero saltati. Totale 403/405. Quattro avvii Release passati. Fallimenti: aspettativa decimale inglese in test italiano (101.8 contro 101,8 kcal); Bloom verifica isHittable immediata dopo annullamento File mentre la sezione sottostante esiste già. Correzioni limitate ai test: aspettativa italiana e attesa condizionata della raggiungibilità con diagnostica, senza cambiare prodotto. Verifica final-recovery dei soli due casi da avviare; niente nuova suite né avvii Release. Nessuna IPA/deploy.


**Passaggio di consegne su richiesta utente:** monitoraggio interrotto, CI non cancellata. Riprendere da [HANDOFF-2026-11-12.md](HANDOFF-2026-11-12.md) e acquisire l’esito del run 43232065358 prima di qualunque rilancio. Ultimo stato: preflight passato, suite restante e verifiche Release in corso. Nessuna IPA autorizzata.

**Gate finale attuale:** [run 43232065358](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43232065358) sul commit `8ac2d4f5725d624f8a89f8458cf7c03dc2242bc9`, avviato manualmente dopo le verifiche mirate. Suite completa e quattro avvii Release in job separati; package e publish esclusi dall’evento workflow_dispatch. In attesa dell’esito effettivo.

**Candidato pronto per il gate completo senza IPA:** [prova mirata 43229809175](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43229809175), sorgente ff2a894, passata (1 unitario e 2 UI). Ispezionate catture reali di marca Spesotti, 250 ml = 117,5 kcal, cronologia per giorno ed eliminazione del solo giorno selezionato. Le precedenti prove mirate coprono capsule/polveri, identità personale e palette standard/grande. Nel riepilogo storico le fibre non dichiarate restano “—”. La nuova suite completa e i quattro avvii Release sono il prossimo gate; non c’è autorizzazione IPA.

**Verifica attuale:** [43225787669](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43225787669), sorgente `082a238449be7612842ea303ce1f34db5d8734f8`, in corso senza IPA.

**Checkpoint catalogo completo e diagnosi, 12 novembre:** inventario ufficiale 5.323/5.323 URL, 222/222 pagine, ora **2.893 alimenti** dopo verifica di tre esclusioni errate (un vegetale e due prodotti di pollo/tacchino senza suino); **208 Gli Spesotti**, 305 tabelle non disponibili, 5 limiti di etichetta espliciti, un EAN duplicato coerente unificato. Coverage e manifesto in COOP-CATALOG-COVERAGE.json / COOP-CATALOG-MANIFEST.json. Voci locali senza macro non inviano zeri in HealthKit.

Il collaudo completo precedente 43178362187 sul commit 7087d91 ha completato 390 test: 389 passati, un fallimento nel vecchio vincolo di larghezza 60 pt della palette. Quattro avvii Release passati; IPA esclusa. La verifica 43189745646 sul commit 5e05fa3 ha compilato e rilevato un’aspettativa unitaria sulla rimozione della porzione in modifica manuale e due errori UI: propagazione dell’identificatore del diario sul pulsante e helper test che scriveva 300200 invece di sostituire 200 con 300. Correzioni preparate; nessuna nuova suite completa finché non passa la verifica mirata dei soli casi interessati e del latte Spesotti in ml. Non sono esiti verdi del nuovo candidato.

**Nuovo incremento autorizzato il 12 novembre (catalogo e flussi):** richiesta aggiuntiva e conferma META-01 per marche Coop/Spesotti, conservando generici, esclusioni maiale/creatina e gate IPA. Implementati nel sorgente unità capsule/compresse/grammi e ml per etichette liquide, modifica/copia personale, composizioni pubbliche degli integratori, preview eliminabile del solo giorno, cronologia per giorno e palette Liquid Glass compatta. Verifica mirata `catalog-review` da eseguire. Importazione catalogo ufficiale ancora in acquisizione: inventario completo 5.323 URL, schede nutrizionali in elaborazione; il file branded-foods attuale è un segnaposto e NON rappresenta catalogo completato. Il collaudo 43178362187 riguarda esclusivamente il sorgente precedente 7087d91 e non certifica queste modifiche. Nessuna nuova IPA e nessun deploy backend.

**Collaudo finale senza IPA in corso:** [43178362187](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43178362187), commit `7087d91a2f8386281c157c4a80133ece0c105584`. Due job: suite e quattro avvii Release. Packaging e pubblicazione esclusi dal dispatch.

**Prova mirata conclusa:** [43176199615](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43176199615), sorgente `d91aa380d821498cb7722639c0489a2d3318c59c`: 288 unitari e 4 UI passati, zero fallimenti. Ispezionate catture del riferimento Apple Salute (2.200 kcal, 80 kg) e palette standard/grande. Il candidato aggiunge soltanto una protezione alla ricerca dei processi non avviati e salta tale ricerca se la fixture è già pronta; nessun sorgente prodotto modificato. Prossimo gate: singolo workflow manuale lifeos-validate80 con suite completa e quattro avvii Release. Su workflow_dispatch package89/publish89 sono esclusi dalle condizioni evento push.


**Checkpoint 12 novembre — collaudo senza IPA.** [Prova mirata 43176199615](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43176199615) sul commit `d91aa380d821498cb7722639c0489a2d3318c59c`, in corso. Verifica locale: 8 test selettore, 36 test sintetici Finanza/Utenze, 3 test trasformazione Worker e integrazione Attività passati. Gli iniziali errori locali erano dovuti al Worker storico predefinito e alla codifica Windows: con Worker75 rigenerato e UTF-8 i controlli passano. Nessun dato personale interrogato e nessun deploy.

## Candidato finale — nuova chat del 12 novembre 2026

Questa sezione prevale sulla cronologia. Nessuna IPA autorizzata in questa chat e nessun deploy backend. Registro: FINAL-CANDIDATE-2026-11-12. Audit per tutte le aree in [checklist](PROJECT-CHECKLIST.md) e [piano](PROJECT-RELEASE-PLAN.md).

Checkpoint iniziale remoto verificato: codex/revision77 `6a8826d4e1334935798dc9e909449621c013984e`, main `1b80e58e85adfd23cb3f8c38012def651295bee3`. Nessun lavoro locale pendente iniziale né run CI in corso. Il vecchio `2d33d8a` è storico.

Diagnostica acquisita dal run 43113799496 sul commit `db6d6f5e03e4d5cd5bf1dca850372d50063345b6`: 299 test, 298 passati, 1 fallito, zero saltati; suite restante non eseguita. Quattro avvii Release passati. La cattura seed-permission-diagnostic mostra il dialogo Health con Dietary Energy e Weight, mentre l’albero LifeOS non espone interruttori. La fixture resta in request-authorization con permessi not-determined. Il test ora cerca il foglio anche nei processi HealthPrivacyService e SpringBoard, conserva la verifica dei due permessi e dei valori finali. Prova mirata nel contesto di tutti gli unitari prima del collaudo completo, senza packaging.

Non è un nuovo difetto di prodotto dimostrato: cambia solo il test. Restano revisione utente, parità personale Bloom/Finanza, HealthKit fisico, App Group/widget, AlarmKit/suono e accettazione.


**Aggiornamento verificato 12 novembre 2026 — [handoff per nuova chat](HANDOFF-2026-11-12.md).** L’ultimo tentativo build 89, [run 43113799496](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43113799496), è fallito nel preflight Apple Salute: `The Health authorization dialog did not become ready` (`NativeRevision78UITests.swift:408`). Quattro avvii Release passati; confezionamento e pubblicazione saltati. Nessuna IPA 89 da questo tentativo. Il timeout iniziale resta da diagnosticare tramite lo snapshot della fixture; i precedenti test mirati verdi non dimostrano che sia risolto. Le note successive sono cronologia precedente.

**Palette turni, integratori e caricamento artefatti.** La [suite completa](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43094447884) e i quattro avvii Release sono passati; il rilascio è stato bloccato dal servizio upload artefatti GitHub (risposta HTML al posto di JSON). Aggiunto un secondo tentativo di upload senza nascondere un eventuale secondo errore. Nuova palette turni a due colonne, una nelle dimensioni accessibili, nomi completi e orari; integratori generici in Tutti, con Personali separato. Le 11 composizioni generiche dichiarano esplicitamente la dose e usano valori indicativi, modificabili creando una voce personale. Il collaudo mirato include Apple Salute, porzioni, integratori e modifica/annullamento dei turni con testo normale e grande. Il [collaudo mirato](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43107365710) ha superato 14 test unitari e 4 UI. Ispezionando le immagini sono emersi nomi spezzati nella palette; La palette normale a due colonne è verificata nel run 43109687303. Il caso con testo grande ha fallito all’apertura; ora usa una colonna e nessuna animazione di inserimento per evitare il blocco osservato. [Verifica mirata](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43111876770) passata: entrambi i test calendario e catture ispezionate. La produzione esegue tutti gli unitari e i percorsi fragili prima del resto della suite, evitando duplicazioni tramite la lista preflight.

**Revisione supermercato e integratori, 11 novembre.** Catalogo ampliato da 209 a 280 voci senza marche. Valori Ciqual 2025, con crescenza da [CREA](https://alimentinutrizione.it/tabelle-nutrizionali/160890). Gli integratori personali usano valori per dose, con zero calorie ammesse e micronutrienti opzionali. Salute conserva selezione giornaliera e storico, con ritorno Oggi. Il log completo del [test precedente](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42611075782) mostra entrambi i valori attesi nel Riepilogo: il solo errore era l’attesa iniziale di 20 secondi. Il test ora attende fino a 60 secondi, interrompe in caso di errore e limita gli alberi diagnostici alle anomalie. Il [collaudo iOS](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43084986627) ha superato 11 test UI, inclusi integratori, catalogo e storico. Corrette due condizioni emerse: rifiuto di energia zero con macro nonzero e posizione ripristinata nell’editor di Apple Salute. Nel [collaudo mirato](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43089261061) sono passati tutti i 13 test nutrizionali e il salvataggio dell’integratore. Apple Salute è ancora bloccante: lo scorrimento verso l’alto ha chiuso il foglio. Il [nuovo controllo](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43091973393) arresta il gesto alla prima riga visibile. Il [collaudo finale](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43091973393) ha superato tutti i 13 test nutrizionali, il salvataggio dell’integratore e il test Apple Salute con 2.200 kcal e 80 kg nel Riepilogo. [Produzione build 89 in corso](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43094447884) con gate completi. Catture reali di catalogo, dosi e storico acquisite; prova fisica aperta.

**Build 89 (0.10.27), [secondo tentativo fallito](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42587960947).** Il [primo collaudo](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42578884079) ha completato quattro avvii Release e ha avuto un solo errore UI: il test storico di Bloom cercava ancora Riscopri. Il test ora verifica le sezioni approvate e la persistenza delle note. Viene eseguito per primo nel collaudo pre-IPA. Pacchetto e pubblicazione sono stati saltati nel primo tentativo. Il secondo collaudo ha superato Bloom e quattro avvii Release. L’unico test fallito è la cattura di Apple Salute, che non ha trovato i due elementi tramite la ricerca del sistema. La [verifica isolata](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42601587539) ha mostrato il rifiuto del permesso di scrittura delle calorie, prima della ricerca. Il test ora verifica lo stato dei due interruttori prima di confermare e interrompe la prova se il salvataggio non riesce. La [seconda prova isolata](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42604652862) ha confermato il salvataggio e si è fermata alla chiusura forzata del processo. Il test ora passa direttamente ad Apple Salute. Il [preflight successivo](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42607730011) ha mostrato le 2.200 kcal attese nel Riepilogo dopo il tap. L’asserzione intermedia sullo stato della riga nell’editor ha comunque interrotto il test. La correzione verifica l’esito nel Riepilogo con i valori attesi di calorie e peso. La pipeline di pubblicazione attende il nuovo collaudo mirato.

**Salute, Dashboard, catalogo e Bloom.** Checklist 9 novembre implementata su `codex/revision77`. Compilazione e 38 test unitari più 9 UI superati al simulatore iPhone 15 Pro sul commit `78578ab` ([collaudo](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42573602745), [catture e filmato](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42573602745/artifacts/13654668637)). Il commit `a922361` aggiunge solo fixture DEBUG, selezione CI e un test UI passato per Diario storico, classifica alimenti e omega-3 ([catture aggiuntive](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42575533916/artifacts/13656015393)). Verificati a vista anche testo grande e scorrimento in entrambe le direzioni. L’utente ha autorizzato la pubblicazione della build 89 dopo aver ricevuto i render. La prova su iPhone resta aperta.

Le barre usano riferimenti per uomini adulti da [SINU LARN V](https://sinu.it/wp-content/uploads/2025/07/Tabelle-riassuntive_online.pdf), [EFSA per il potassio](https://www.efsa.europa.eu/en/press/news/161025) e [EFSA per omega-3](https://www.efsa.europa.eu/sites/default/files/2017_09_DRVs_summary_report.pdf). L'avviso indica un apporto registrato sotto il fabbisogno medio LARN di vitamina C, zinco, ferro, calcio, B2 o B6. Si attiva a settimana conclusa, con sette giorni di valori per tutte le voci e senza stime. Per gli altri nutrienti restano visibili i progressi. Le medie escludono giorni senza dati e la simulazione usa gli ultimi sette giorni conclusi.

**Build 88 (0.10.26), IPA pubblicata.** Calendario Giorno aggiornato, puntini nel Mese, Salute e Nutrizione. Suite completa, quattro avvii Release, pacchetto e checksum verificati sul commit 5be4038. [Scarica LifeOS-88.ipa](https://github.com/azeroualit-cloud/LifeOS/releases/download/ios-0.10.26-build88/LifeOS-88.ipa) · [Collaudo e pubblicazione](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42523292569). Firma Signulous e prova su iPhone da eseguire.

**Calendario Giorno.** Variante grafica per revisione con data a sinistra, turno in pillola, superficie Agenda unica, colori limitati ai marcatori e azione Liquid Glass sopra la navigazione. Catture reali standard e testo grande disponibili. Primo collaudo 4/5, una disuguaglianza sui bordi del test è fallita per circa 0,00001 pt. Correzione della tolleranza verificata nel [collaudo mirato](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42522498757). [Catture e diagnostica](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42521276245/artifacts/13633628333).

**Calendario Mese.** Implementato un puntino per evento, tre per riga, con conteggio leggibile da VoiceOver. L’utente chiede una proposta grafica per la vista Giorno, da valutare a parte. Due test UI passati su e9fd592, inclusi cinque eventi su due righe e ritorno alla stessa settimana. [Schermate reali](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42520092685/artifacts/13633108552).

**Nutrizione, revisione simulatore.** Sorgente con 30 cocktail, consumo stimato per bicchiere, alimenti personali locali, 209 alimenti generici e 18 opzioni compatibili con pesatura con osso. Apple Salute riceve unità alcoliche (12 g/UA), folati in massa e vitamina K totale quando entrambi i componenti sono disponibili. ALA, EPA e DHA restano in LifeOS. L’utente ha escluso la creatina e ha chiesto schermate reali prima di decidere sull’IPA. Compilazione, 16 test unitari e 3 test UI superati sul commit cc6a240. Sei schermate reali esportate. Verifica Apple Salute su dispositivo ancora aperta. [Collaudo](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42516427060) · [Catture simulatore](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42516427060/artifacts/13631976991).

**Tempi IPA.** Pilota approvato e implementato su codex/revision77. Nel workflow LifeOS development preview and focused checks, mode=trial seleziona test a partire dal sorgente dell’ultima build distribuita e verifica un avvio Release pulito. Per il pilota, solo Salute e Nutrizione hanno una mappa ristretta. File condivisi o sconosciuti richiedono suite completa. L’opzione package_trial predefinita a false attiva un artefatto unsigned solo con richiesta esplicita sul ramo di lavoro. Il flusso di produzione conserva i gate completi. Prima misurazione end-to-end da eseguire.

**Collaudo IPA.** La build 87 ha superato 375 prove e quattro avvii Release. Tre test Nutrizione falliscono sul campo Fibre a testo accessibile con tastiera aperta, come nelle build 85 e 86. La suite seriale della 87 è durata circa 65 minuti. La correzione libera spazio di scorrimento nel foglio accessibile e migliora la diagnosi del test. La pipeline anticipa i tre casi e rimuove la doppia esecuzione delle prove di layout Salute. Copertura completa e gate IPA conservati. [Verifica mirata](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42509002706) sul commit b64edfa. La compilazione è passata, poi tre prove hanno rilevato Carboidrati da 1 a 4 punti oltre il limite dopo gli swipe. Il test ora trascina nel margine per evitare l’interazione con i campi e allega la schermata in caso di errore; La [seconda verifica mirata](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42510268817) sul commit 1c29dda è passata, inclusi i tre casi di Nutrizione. [Diagnostica build 87](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42501436059/artifacts/13628795850).

**Build 87 (0.10.25).** Vitamina C e zinco sotto i macro nella schermata Salute, con obiettivi giornalieri LARN per uomini adulti. La consegna IPA già richiesta include la correzione dopo il collaudo iOS. [Run CI](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42501436059) sul commit 42d083d.

**Build 86 (0.10.24), rilascio autorizzato.** Aggiunge vitamina C e zinco in primo piano in Salute → Micronutrienti, dettaglio consultabile, riferimenti per profilo, copertura del diario e scrittura Apple Salute per i valori supportati e autorizzati. La pipeline richiede suite completa, quattro avvii Release e verifica dell’IPA prima della pubblicazione. [Collaudo e pubblicazione](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42498975363) sul commit `d3f94e9`.

**Build 85 (0.10.23), rilascio autorizzato.** Include la vista Giorno con ritorno diretto al Mese, il catalogo senza maiale con piatti marocchini, la pesatura con osso e gli aggiornamenti visivi del ramo corrente. Pubblicazione su GitHub Releases dopo suite completa, quattro avvii Release e verifica del pacchetto. [Collaudo e pubblicazione](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42496148533) in corso sul commit `646e708`.

**Agenda Giorno.** L’utente ha scelto la lista compatta e richiesto il ritorno diretto al Mese. Implementati apertura da mese o striscia Dashboard, frecce, turno, sezioni dell’agenda e Aggiungi evento in basso. Mese resta alla posizione originaria. [Collaudo iOS](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42495836333) sul commit `444f31d`.

**Catalogo halal e marocchino.** Escluse nove voci di maiale o con carne non identificata. Aggiunte tredici voci, comprese varianti di couscous, tajine e pastilla. Sette voci supportano il peso con osso con stima edibile. [Verifica iOS](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42494307645) sul commit `20ea12b`. L’utente ha respinto il foglio proposto per l’agenda del giorno.

**Revisione post build 84.** Prima tranche nel sorgente: 188 alimenti Ciqual e icone per famiglia, Calendario mensile e Dashboard, pulsanti Categorie di Attività in Liquid Glass, contrasto e tastiera del pannello Nutrizione, bordi e padding di Salute. [Verifica simulatore](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42493721112) in corso su `b7bb685`. La [proposta per agenda e dati nutrizionali](CALENDAR-NUTRITION-NEXT.md) dettaglia i passaggi aperti.

**Build 84 (0.10.22).** Suite completa, quattro avvii Release e pacchetto verificati sul commit `d31c640`. La creazione della release GitHub ha restituito HTTP 403. [Artefatto Actions con IPA e checksum](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42491009239/artifacts/13624595609).

**NUTRITION-DATE-CLIP-01, 8 novembre 2026.** Il calendario era tagliato su iPhone, anche nel flusso con «Cerca alimento». La correzione approvata apre Data in un foglio a tutta larghezza con Fine e Annulla e conserva i nutrienti inseriti. Registrata la [regola UX-DATE-PICKER-01](USER-DECISIONS.md#ux-date-picker-01--active-8-novembre-2026). [Verifica al simulatore](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42481363683) superata sul commit `c2c7e8b`, con testo standard e grande. Prova su iPhone ancora aperta.

**Build 83 (0.10.21), IPA pubblicata.** [Download diretto](https://github.com/azeroualit-cloud/LifeOS/releases/download/ios-0.10.21-build83/LifeOS-83.ipa). Suite completa, quattro avvii Release e verifica pacchetto superati nel [run 42404491236](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42404491236) sul sorgente `75a9af4`. SHA-256 `a7449e22405809d93e01f02298e87addcc6be172f6a8fed3489115d21bd14cd4`. Firma Signulous, prova iPhone e accettazione aperte.

**Catalogo alimenti generici, 7 novembre 2026.** Il sorgente contiene 145 voci italiane Ciqual 2025, barra «Cerca alimento» con lente e «Generic» sotto Biscotti. Catalogo e layout Salute condividono il [collaudo iOS](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42387125517) sul nuovo sorgente. Il [run precedente](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42386785838) è stato annullato dalla CI quando è arrivato il nuovo commit. Lo spostamento delle azioni Salute è [approvato](USER-DECISIONS.md#health-actions-bottom-01--active-7-novembre-2026) e implementato nel sorgente. I due pulsanti restano sopra la barra di navigazione durante lo scroll. Compilazione e test selezionati passati al simulatore sul commit c930a9f. Le prove includono la ricerca di Biscotti, la porzione e i pulsanti Salute con testo standard e grande. Verifica su iPhone ancora aperta.

Il nuovo catalogo cita Anses. 2025. Ciqual French food composition table. I codici delle voci nel file locale corrispondono al [dataset Ciqual 2025](https://zenodo.org/records/17550133). I valori sono per 100 g. Per il calcolo delle porzioni, «tracce» è trattato come zero e un valore indicato con un limite superiore come metà del limite. Le righe con valori mancanti sono escluse. Lo storico conserva i valori già registrati.

**Correzione budget utenze approvata.** Cambiare la competenza di una bolletta collegata a un piano stimato ricalcola anche la stima del mese corrente nel budget. Le quote effettive hanno precedenza. Caso sintetico da 221,79 € verificato: 73,93 € a novembre, con movimento unico e fondo di novembre invariato. 19 test del Worker e 3 test della trasformazione passati. Deploy Cloudflare verificato su lifeos e lifeos-native-test nel [run 42372669757](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42372669757). Per una bolletta corretta prima del deploy, confermare nuovamente il periodo nel movimento esistente.

**Build 82 (0.10.20), candidata.** Redesign nativo Dashboard e Salute autorizzato con richiesta esplicita di IPA. Il workflow pre-IPA esegue la suite completa e quattro avvii Release prima di produrre LifeOS-82.ipa come artifact. Catalogo offline USDA SR Legacy (4.612 voci) e diario con registrazioni locali e campioni energetici leggibili in Apple Salute. Collaudo e packaging da verificare in Actions.

**LifeOS 0.10.19 build 80 consegnata.** [IPA](https://github.com/azeroualit-cloud/LifeOS/releases/download/ios-0.10.19-build80/LifeOS-80.ipa), SHA-256 80a4e4759c810e2f2f69ef860a128d8cd020cf133cfa2e223cc4d51edf9f60c0. Sorgente 5aba0d5b888471025a45568d6ff567199b5a4fec. [Suite 368/368](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42224387516), [avvii Release 4/4](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42224387516), [confezionamento verificato](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42235788082). Restano firma Signulous, aggiornamento sul telefono, parità dei dati personali, verifiche fisiche e accettazione esplicita.

**Collaudo pre-IPA superato.** Sorgente 5aba0d5b888471025a45568d6ff567199b5a4fec. [Suite completa](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42224387516): 368/368, zero falliti e zero saltati. [Avvii Release](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42224387516): 4/4 sullo stesso sorgente in un job separato. Confezionamento della build 80 autorizzato.

**Secondo collaudo build 80.** Run 42213901536: 366/368 prove passate, quattro avvii Release superati. I soli due fallimenti riguardano Carboidrati con testo accessibile e tastiera aperta. Ripristinata la geometria accessibile del foglio già verificata nella build 79; mantenute le modifiche per testo standard.

**Primo collaudo build 80.** Run 42203045463: 362/368 prove passate, 276/276 unitari, quattro avvii Release superati. Corrette geometria dei comandi e copertura dei test UI: il pulsante Dashboard deve essere interamente sopra la tab bar prima del tocco con testo grande; per il riferimento Apple Salute restano invariati identificativo e valori attesi. Nuovo collaudo richiesto.

**Revisione UI richiesta dopo la build 79.** UI-80-01 corregge allineamento e miniature nelle categorie Bloom, azioni Dashboard in Liquid Glass neutro, pannello rapido Nutrizione e riepilogo Salute con azioni testuali centrali. Nuova IPA autorizzata dopo collaudo. Suite e quattro avvii Release da verificare sul candidato, in job separati.

**LifeOS 0.10.18 build 79 consegnata.** [IPA](https://github.com/azeroualit-cloud/LifeOS/releases/download/ios-0.10.18-build79/LifeOS-79.ipa), SHA-256 f7a9155e27fc27fd30a39e8422a43bfa26bdfdae69f0920ed87cf4c1d22a6f15. Sorgente 2d33d8aba9dad6d996cbaff81b99a1212a53ba20. [Suite 368/368](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42124676946), [avvii Release 4/4](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42189948045), [confezionamento verificato](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42194114583). Restano firma Signulous, aggiornamento sul telefono, parità dei dati personali, verifiche fisiche e accettazione esplicita.

**Collaudo pre-IPA superato.** Sorgente 2d33d8aba9dad6d996cbaff81b99a1212a53ba20. [Suite completa](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42124676946): 368/368, zero falliti e zero saltati. [Avvii Release](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42189948045): 4/4 sullo stesso sorgente dopo il timeout della fase originale. Confezionamento della build 79 autorizzato.

**Recupero avvii Release.** Il [run 42181976367](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42181976367) ha preparato la sessione sintetica e raggiunto il limite di 65 minuti durante la fase Release. Verifica ripetuta solo per gli avvii, con più tempo e due simulatori accesi invece di tre. Suite 368/368 conservata. Nessun packaging avviato.

**Collaudo pre-IPA (6 novembre 2026).** Suite completa passata nel [run 42124676946](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42124676946) sul commit 2d33d8aba9dad6d996cbaff81b99a1212a53ba20. GitHub ha interrotto la fase avvii Release al limite del job (120 minuti). Verifica separata dei quattro avvii sul medesimo sorgente, senza ripetere la suite e senza packaging.

**Consegna corrente (5 novembre 2026).** Autorizzata una singola nuova IPA dopo il superamento del collaudo pre-IPA. Suite completa e quattro avvii Release nel [run 42124676946](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42124676946) sul candidato 2d33d8aba9dad6d996cbaff81b99a1212a53ba20. Esito da acquisire. Ultima release verificata: 0.10.17 build 78. Firma Signulous, verifica iPhone e accettazione utente restano separate. Nessun deploy backend o cancellazione autorizzati.

**Calendario corretto e verificato:** run 42116279080 sul commit 9e06668, build riuscita, 7/7 NativeActivityTests inclusi quattro fusi e cambi ora, UI calendario 1/1. In GMT evento 5 novembre mostra 5 nell’editor prima e dopo salvataggio e resta nell’agenda del 5. Accettazione su telefono e collaudo finale complessivo restano aperti. Nessuna IPA/deploy.

**Calendario:** correzione del fuso civile approvata esplicitamente dall’utente; implementata la visualizzazione della data nell’editor con il calendario civile esistente, test su fusi e DST e UI preparati. Prove sul simulatore da eseguire; non dichiarare risolta prima dell’esito.

**Apple Health reference 42113026579:** 0f8c78a, build e test dedicato 1/1 passati; consenso sintetico via UI, fixture Dati pronti, Salute mostra 2200 cal e 176,4 lb. Il precedente errore di autorizzazione non si è ripetuto; stabilità e prova HealthKit fisica non sono garantite da una singola ripetizione. Calendario: errore data visualizzata riprodotto e correzione prodotto in attesa di approvazione DEV-02; vedi sotto. Navigazione test aggiornato ancora da rieseguire, quattro avvii Release non eseguiti.

**Diagnostica calendario 42109968064:** compilazione riuscita; giorno selezionato 2026-11-05, fuso processo GMT. Editor mostra 4 novembre prima e dopo riapertura, mentre evento compare nell’agenda del 5: discrepanza di presentazione riprodotta, non perdita del record. Fix prodotto da proporre secondo DEV-02. Apple Health non è stato eseguito in questa run, nonostante selettore previsto; workflow aggiornato per una prova mirata per volta.

**Collaudo finale 42094752571:** c2bb2af, 364/367 prove passate, 3 UI fallite e quattro avvii Release saltati. Il calendario mostra 4 novembre dopo selezione del 5: possibile differenza di fuso, dati salvati da verificare. Apple Health fixture ha segnalato scrittura non autorizzata dopo consenso UI, sebbene riuscita in run precedente. Navigazione: test adeguato allo stack. Preparata diagnosi dedicata per calendario e HealthKit, ancora da eseguire; nessuna modifica prodotto, IPA o deploy.

**Collaudo finale 42079725780:** main 9bd4a13, compilazione riuscita, 362/367 test passati inclusi 275 unitari; cinque UI falliti (precedente: 25). Avvii Release saltati. Analisi: test calendario cercava una data diversa da quella selezionata; Salute fermava scroll prima di mostrare la scheda intera; navigazione ignorava stack calendario conservato; Apple Health cercava peso senza scorrere feed virtualizzato; Abitudini aveva tastiera aperta sopra Salva. Modifiche diagnostiche ai test preparate, ancora da eseguire; non assumere che i problemi siano risolti. Nessuna IPA o deploy.

**Collaudo finale run 42060601929:** main 85caca8 autorizzato e sincronizzato; compilazione e 275 unitari riusciti; UI 25 fallimenti su 92. Dieci test revisione 78 riusciti. Gli avvii Release sono stati saltati. Analisi log: numerosi test storici presumevano tab, card o finestra home precedenti; aggiornamenti ai test preparati e da verificare. Evento calendario mancante nel giorno atteso e riferimento BodyMass non visibile in Apple Salute richiedono diagnosi; non sono classificati come risolti. Preparato artifact diagnostico leggero per prossime esecuzioni. Nessuna IPA o deploy.

**Main:** il 5 novembre 2026 l’utente ha autorizzato esplicitamente l’aggiornamento diretto del ramo principale con il ramo di lavoro, per sbloccare il collaudo finale. Verificare l’esito effettivo del push e lo SHA remoto; nessuna autorizzazione IPA o deploy.

**QA-004 compatto run 42056808149:** commit 4adc7bf, compilazione riuscita, 275/275 unitari e 6/6 UI passati. Finanza supera il confronto geometrico. Bloom standard raggiunge il fondo; con testo grande arriva alla nota 121 al gesto 67 e la apre. Screenshot finale controllato: ultima card raggiungibile sopra tab; spazio visibile ridotto con testo molto grande, non valutato come accettazione visiva. Prova su iPhone ancora necessaria.

**QA-004 compatto run 42053108157:** 275 unitari e verifica standard passati. La prova Bloom con testo grande è inconclusa: dopo 12 gesti XCTest ha atteso 60 secondi lo stato inattivo, poi la query della tab è scaduta; la causa non è stabilita. Il confronto Finanza è fallito per un secondo errore infinitesimale di arrotondamento. Preparata una ripetizione con tolleranza di un pixel e meno letture ripetute di coordinate, mantenendo gli assert.

**QA-004 compatto ripetizione:** run [42053108157](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42053108157), focused/dashboard/compact su bbd35f0, avviata con timeout adeguato e tolleranza geometrica di un pixel. Esito pendente.

**QA-004 compact run 42048485584:** 275 unitari passati; standard raggiunge il fondo. Testo grande interrotto a timeout 360s, dopo checkpoint 20 al 28%, senza raggiungere la nota finale: tempo del test esteso sulla base della prova, assert invariati. Altro test UI Finanza fallito per differenza floating point 0,00000000000006pt: confronto reso robusto con tolleranza di un pixel fisico. Nuova verifica necessaria.

**QA-004 compatto:** run [42048485584](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42048485584), focused/dashboard/compact su 8190eef, avviato; esito pendente.

**QA-004 run 42044400960:** 275 unitari e 6 UI passati; Dashboard, Salute, Bloom ultimo contenuto raggiungibile sopra tab, standard e testo grande su simulatore principale. Bloom con 122 note raggiunge la 121 al gesto 96; screenshot controllato. Compatibilità schermo compatto e iPhone fisico ancora da verificare.

**QA-004 verifica estesa:** run [42044400960](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42044400960), focused/dashboard su b1ef2ff, avviata dopo evidenza 81% a 80 gesti; esito pendente.

**QA-004 diagnosi run 42019184325:** Bloom grande avanza 0→19→40→81% in 80 gesti, con note fino a 120 visibili; nota 121 non ancora raggiunta. Limite del test esteso a 120 gesti, assert invariati; nuova prova necessaria.

**QA-004 diagnostica:** run [42019184325](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42019184325), focused/dashboard su fd79435, avviato con catture intermedie note visibili; esito pendente.

**QA-004 Bloom grande:** run 42015355697 non raggiunge la nota 121 dopo 80 gesti; causa non stabilita. Aggiunte catture e identificativi delle note visibili durante lo scroll, senza ridurre assert; nuova prova diagnostica necessaria.

**QA-004 run 42015355697:** compilazione e 275 unitari passati; 5/6 UI passati. Standard Dashboard/Salute/Bloom passato; testo grande Dashboard/Salute passati; Bloom grande non ha raggiunto la nota finale nella fixture. Diagnosi causa in corso, nessuna correzione app autorizzata implicitamente.

**QA-004 run corrente:** [42015355697](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42015355697), focused/dashboard su 8bba1c6, ripete il test con gesto confinato sopra tab; esito pendente.

**QA-004 run 42011651611:** 275 unitari e 5/6 UI passati; Dashboard/Salute standard e grandi e Bloom standard verificati visivamente. Bloom grande inconcluso: il gesto del test ha selezionato la tab Attività; corretto test confinando il drag sopra la barra senza ridurre assert, ripetizione necessaria.

**QA-004 ripetizione:** run [42011651611](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42011651611), focused/dashboard su 5601cb7, avviato con selettore Bloom robusto; esito pendente.

**QA-004 run 42009421635:** 275 unitari e 5/6 UI passati. Dashboard/Salute testo grande e prova standard inclusa Bloom riuscite; test Bloom testo grande interrotto perché XCTest ha perso identifier dello scroll. Selettore del test reso robusto senza eliminare assert su ultima nota, posizione e apertura; ripetizione necessaria.

**QA-004 verifica:** run [42009421635](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42009421635), focused/dashboard su commit 54f287b, avviato. Include test standard e testo grande su Dashboard, Salute e Bloom. Esito pendente.

**T11 blocco dispatch:** workflow finale non registrato sul ramo predefinito; tentativo fast-forward main rifiutato da revisione automatica per rischio di modifica diretta al ramo principale. Nessun push main, deploy o IPA. Continuano prove indipendenti sul ramo codex/revision77; approvazione necessaria per avanzare main.

**Collaudo finale in preparazione:** aggiunti test UI diagnostici per ultimo contenuto sopra tab bar (standard/testo grande) e separati i simulatori del ciclo Release per avvio fresh e sessione sintetica. Verifiche locali sintassi Python/selettore passate; comportamento iOS e quattro avvii non ancora eseguiti sul nuovo workflow. Nessuna IPA.

**QA-013 verificata al simulatore:** run [42005224764](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42005224764), commit 6833eb6, compilazione, 275 unitari e 7 UI passati. Frame accessibile pillole 44pt, elemento unico/label, tap al bordo e importazione/persistenza sintetica passati. Screenshot confrontato: aspetto pillole conservato. Verifica su iPhone e accettazione prodotto restano pendenti.

**Verifica Bloom:** run [42005224764](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42005224764) focused/bloom, sorgente 6833eb6, avviato; esito pendente.

**QA-013 correzione compilazione:** sostituito modifier `.accessibilityFrame` non disponibile con `contentShape(.accessibility, Capsule())`; effettiva compilazione e frame AX ancora da verificare.

**Run 42004075338:** commit ea5a71e, compilazione fallita: SwiftUI View non espone `.accessibilityFrame`; nessun test eseguito. Diagnosi e correzione in corso. QA-013 non risolto; nessuna IPA.

**Verifica Bloom QA-013:** run [42004075338](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42004075338), focused/bloom su ea5a71e, avviato; controlla frame, unicità, tocco e import. Esito pendente.

**QA-013:** secondo intervento usa geometria della pillola per il frame accessibile, senza modifica visiva. Prima correzione non efficace nel run 42000813725; seconda ancora da compilare/verificare al simulatore.

**Run 42000813725:** commit d2dbe6b, 275 unitari e 26/27 UI passati. Salute QA-014: test passati, screenshot titoli non spezzati; accettazione utente e dispositivo fisico pendenti. Bloom QA-013: tap al bordo passato, frame AX ancora 18pt anziché 44; prima correzione non efficace, nuova diagnosi in corso. Calendario passato. Nessuna IPA.

**Verifica Salute/Bloom:** run [42000813725](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42000813725) focused/all su d2dbe6b, avviata; esito pendente. Il run Bloom 42000362118 è stato annullato prima della compilazione per unificare controlli. QA-013 e QA-014 non ancora verificate al simulatore.

**Preview Bloom 41998067334:** commit e9eb9dd, 20 test unitari e 2 UI Bloom passati. Il selettore preview non include test frame AX/picker/bordo: verifica focused Bloom successiva necessaria. QA-013 ancora aperto, nessuna IPA. QA-014 Salute non coperto da questa run.

**QA-013 e QA-014:** approvate correzioni Bloom (solo frame accessibile, aspetto invariato) e titoli Salute; modifiche preparate, verifica simulatore pending.

**QA-014:** utente ha approvato correzione titoli Salute; intestazioni aggiornate con titolo e data su righe distinte. Compilazione e resa visiva ancora da verificare. QA-013 Bloom in attesa scelta dopo visualizzazione della schermata reale.

**Run 41948496725, bfca462:** compilazione e 275 unitari passati, 26/27 UI passati. Calendario corretto passato. Bloom: tap a 21pt dal centro risponde, ma frame accessibile Libreria misura 18pt contro requisito 44pt; test import si ferma prima del picker. Correzione proposta, in attesa di risposta. Nessuna IPA.

**Audit Finanza live:** run [41949645412](https://github.com/azeroualit-cloud/LifeOS/actions/runs/41949645412), commit 2bb3f94, passato con `LIFEOS_BACKEND_AUDIT_ONLY=1`: lettura settings/sorgenti e confronto patch guardata, 3 test trasformazione passati; nessun record finanziario interrogato né deploy. Non dimostra comportamento o importi reali né parità integrale Worker.

**Run corrente 41948496725:** focused/all su bfca462, avviato per test calendario aggiornato e diagnosi target Bloom; esito pendente. Non equivale a verifica finale o IPA.

**Run 41944119975, commit 4f920f9:** compilazione e 275 unitari passati, 24/26 UI passati. QA-012: nuovo test testo grande+tastiera passato e screenshot EFC67C7C verificato, calorie e bottone separati; accettazione visiva utente e prova iPhone pendenti. Fallimenti UI: test Calendario antecedente alla correzione bdb2749; Bloom misura frame accessibile 18pt contro 44pt, causa da distinguere dalla dimensione touch reale. Griglia Salute verificata al simulatore ma titoli spezzati: correzione visiva proposta, approvazione pendente.

**Run 41944119975:** commit 4f920f9, compilazione riuscita; 26 UI con 2 fallimenti, di cui uno nella suite Salute. Identità e cause in analisi: log completo nell’artefatto non ancora letto. QA-012 non dichiarato risolto.

**Backend sintetico, 5 novembre:** 19/19 test Attività/movement-order passati su SQLite in memoria e bundle locali build-68/build-70; nessuna verifica live. Test calendario aggiornato nel commit bdb2749 per espandere la giornata prima di controllarla; ancora da eseguire su simulatore.

**Verifica corrente:** run [41944119975](https://github.com/azeroualit-cloud/LifeOS/actions/runs/41944119975), focused/all, commit 4f920f9, avviato; esito pendente. Comprende la correzione QA-012, il test Salute aggiornato e la regressione calendario. Run precedente 41940411529: 272 unitari e 20 UI passati, 2 UI falliti; diagnosi calendario in corso.

**Run Salute 41940411529:** sorgente 5bf5f5e, compilazione passata; suite UI 22 test con 2 fallimenti, suite NativeRevision78UITests 4/4 passati. Cause in analisi tramite artefatti; nessuna accettazione visiva o prova fisica. QA-012 successivo, non incluso nel run.

**QA-012:** correzione della sovrapposizione e test UI aggiunti su richiesta utente; ipotesi da verificare al simulatore, non ancora dichiarata risolta.

**Salute T08/T09:** prima implementazione sul commit 5bf5f5e, anteprima simulatore run 41940411529 in corso. Lettura macro, griglia e cronologia sono implementate ma non ancora verificate. Nessuna IPA o deploy.

**Nutrizione, verifica visiva:** run 41894390397: 272 unitari e 5 UI passati, incluso retry accessibile. Screenshot del pannello con tastiera e testo grande mostra possibile sovrapposizione del bottone al riepilogo calorie: QA-012 aperto. Video non analizzato; nessuna accettazione visiva o prova fisica.

**Verifica nutrizione:** run [41894390397](https://github.com/azeroualit-cloud/LifeOS/actions/runs/41894390397), sorgente d420384, concluso con successo: compilazione, test focused ed esportazione prove riusciti. Le schermate e il video non sono ancora stati riesaminati in questa sessione; accettazione visiva e prova HealthKit fisica restano aperte. Nessuna IPA.

**Salute:** HEALTH-GRID-02 confermata: griglia 2×2, nutrienti 1×4, pulsanti affiancati come seconda anteprima, senza testo e con icone esistenti. Deroga G08/G09/G12/G13 limitata al riepilogo. Implementazione e prove ancora da fare.

**Nota cronologica superata:** run focused nutrizione [41894390397](https://github.com/azeroualit-cloud/LifeOS/actions/runs/41894390397), sorgente d420384, avviato; esito non ancora verificato. Anteprima proposta Salute: [contratto](HEALTH-GRID-PREVIEW.md) e [immagine](design/health-grid-proposal.png); conflitto HEALTH-GRID-CONFLICT-01 in attesa di conferma esplicita. Nessuna modifica Salute autorizzata dalla sola anteprima.

**Verifiche del reparto:** 35/35 test sintetici Finanza passati con `manual/build-75/worker.js` per entrambe le baseline; il primo tentativo con budget build-70 ha avuto 5 fallimenti per baseline precedente. Nessun audit live o deploy. Aggiunto test Bloom esplicito per la scelta mantieni: compilazione e verifica simulatore ancora da eseguire.

**T01 in verifica:** selettore esteso ad attività/calendario/turni, runner macos-15 scelto dopo probe; pipeline finale manuale completa senza packaging aggiunta, non ancora eseguita. Il push di questo checkpoint usa [skip ci] per evitare preview duplicata: segue una sola verifica focused nutrizione sul commit preciso. Il trigger automatico resta attivo per i successivi push. SDK/runtime 26.2 non equivalgono alla prova di riferimento iOS 27.

**Audit preparatori:** in Salute zero viene oggi scartato e il forecast usa intervalli di 86400 secondi; test su nil/zero e date civili necessari prima di dichiarare T08/T09 verificati. Bloom ha copertura sintetica import/riavvio/copy/replace; restano da provare keep esplicito, ricerca/fissati/categorie, mappa, crop/pager, filtri Riscopri e Intent reale. Nessun backup privato letto.

**Audit preparatorio T06:** test sintetici locali competenza 7/7 passati il 4 novembre 2026 (`node --test backend/utilities/tests/competence.test.mjs`); include 221,79/3 e controlli unicità. Nessun audit live eseguito e T06 resta aperto; E10 personale non dimostrato.

**Capacità CI aggiornata:** run 41873100610 tentativo 2 riuscito su macos-15-arm64, Xcode 26.3, SDK/runtime iOS 26.2. È una prova di disponibilità runner, non un test dell’app; il retry nutrizionale resta non verificato.

## Aggiornamento operativo — piano approvato, 4 novembre 2026

Il piano completo è autorizzato ed è in corso: [piano](PROJECT-RELEASE-PLAN.md), [copertura](REQUIREMENT-COVERAGE.json), [manifesto](EXECUTION-MANIFEST.json). I precedenti passaggi che indicano solo pianificazione o accettazione Bloom pendente sono storici e superati. Bloom è accettato visivamente, non per produzione; retry nutrizione resta non verificato; IPA 78 non accettata. Nessuna nuova IPA né deploy autorizzati. T07 prevede anteprima e conferma dei conflitti prima della modifica di Salute.

## Mandato Astra aggiornato — piano dell’intero progetto

L’utente richiede il piano completo di tutte le modifiche mancanti fino all’IPA finale, non solo Salute. Leggere [PROJECT-PLAN-BRIEF.md](PROJECT-PLAN-BRIEF.md); il brief Salute è un allegato. Includere una proposta di task per Terra e sottoagenti con modelli economici, verificando costi e capacità reali. Nessun agente avviato o configurato da questo aggiornamento, nessuna implementazione e nessuna IPA autorizzate.

## Passaggio pianificazione Salute — 4 novembre 2026

Nuovo obiettivo HEALTH-UX-01: Salute per bodybuilding, dati immediati e minimo attrito. Aggiornamento documentale autorizzato, nuovi inserimenti/database NON implementati o approvati. Leggere [checklist unificata](PROJECT-CHECKLIST.md) e [brief Astra → Terra](HEALTH-BODYBUILDING-BRIEF.md): distinguere obiettivo fermo, layout/catalogo non vincolanti e conflitti da confermare. Nessuna nuova chat creata automaticamente, nessuna IPA.

Ultimi controlli 41871989512 e 41873100610 terminati senza runner assegnato: annotazioni GitHub confermano capacità macOS arm64 insufficiente, nessuno step eseguito. I riferimenti «in coda» nelle note cronologiche sotto sono superati da questo aggiornamento; nessun nuovo test avviato per il passaggio.

## Incremento corrente — nutrizione rapida (4 novembre 2026)

NUTRITION-DIRECT-01: render approvato con «ok approvo», implementazione autorizzata. Dashboard con solo pulsante Nutrizione; foglio con proteine/carboidrati/grassi/fibre effettivi, calorie automatiche e data. Il flusso per 100 g è sospeso; storico non migrato. Fonte e prove: [NUTRITION-QUICK-REVIEW.md](NUTRITION-QUICK-REVIEW.md).

Compilazione riuscita, 271 unitari e quattro UI passati nel run 41853040353; un UI accessibilità fallito nella ricerca del campo disabilitato. Video nativo mostra valori conservati, errore e Riprova visibili, foglio aperto dopo scroll. Il run 41856609394 è terminato senza runner assegnato e senza eseguire test (annotazione GitHub: “The job was not acquired by Runner of type hosted even after multiple attempts”). Anche 41859714562 è terminato senza runner acquisito, nessun test eseguito. Workflow sviluppo spostato su macos-26 standard, mantenendo il selettore compatibile già esistente; verifica 41871989512 sul commit cad0a7b5 in coda. Nessuna IPA autorizzata (IPA-GATE-01). Non dichiarare ancora completato il retry di questa versione. Nessuna nuova IPA, nessun deploy, nessuna verifica HealthKit su dispositivo fisico. Il render approvato non costituisce accettazione dell’implementazione.

Aggiornato il 4 novembre 2026. Questo documento prevale come riepilogo di stato sui vecchi handoff e sui rapporti cronologici. Le istruzioni dell’utente restano nel registro delle decisioni.

## Valutazione del prodotto

**Build 78 distribuita; non accettata dall’utente per la produzione.** Le foto del telefono mostrano difetti che la precedente verifica non ha coperto adeguatamente: griglia Bloom con card fuori colonna/sovrapposte, modulo nutrizione ingombrante e poco riconoscibile, gerarchia/contesto da correggere. I test verdi non chiudono questi problemi.

## Codice, artefatto e prove

| Campo | Stato |
|---|---|
| Sorgenti app correnti | `native-next/`; Bloom con anteprime verificato e accettato visivamente; nutrizione rapida implementata, verifica recupero accessibilità in corso |
| Versione app e widget | 0.10.17 / 78 |
| Commit sorgente IPA | `33574a2114ea6e0d378f69d06aadf60378cf55e9` |
| Commit attuale repository | Leggere HEAD; include anche regole e report, non una nuova build |
| Validazione | [41721041653](https://github.com/azeroualit-cloud/LifeOS/actions/runs/41721041653), riuscita |
| Prove | 267 unitari, 15 UI, 4 avvii Release; iPhone 15 Pro simulato, SDK/runtime 27.0 |
| Firma e telefono reale | Rifirma Signulous; nessuna prova fisica eseguita dall’agente |
| Artefatto | [Release build 78](https://github.com/azeroualit-cloud/LifeOS/releases/tag/ios-0.10.17-build78) |
| SHA-256 IPA | `d281d9d885ea4cc221022d3c52bf3fe00b876f77273821867d617a2be2b911e7` |
| Accettazione per produzione | **NO — rifiuto esplicito dell’utente** |

## Che cosa è stato effettivamente osservato

- L’utente ha mostrato importazione di 122 note completata. Questo non certifica da solo la parità di ogni contenuto/allegato con l’app Bloom originale.
- La prova UI sintetica copre File → anteprima → importazione → riavvio e dato ancora visibile; non copre sufficientemente una libreria eterogenea di 122 elementi.
- La build 78 includeva il modulo per 100 g; quel flusso è ora sospeso e sostituito nel sorgente dall’inserimento diretto approvato. Restano le altre correzioni da approvare separatamente.
- I concept generati dopo la consegna sono proposte visive: non sono stati implementati come nuova versione dell’app.

## Backend e web

L’ultimo deploy utenze documentato è il run 41630715615, riportato in [REVISIONE-77](native/REVISIONE-77.md). Questo aggiornamento non riesegue un audit live e non distribuisce Worker. La corrispondenza integrale fra `web/worker.mjs` e produzione non è stabilita: non effettuare deploy da una baseline presunta.

## Prossimo lavoro e fonti

Leggere [difetti aperti](OPEN-ISSUES.md), [regole attive](USER-DECISIONS.md), [report di passaggio](AI-HANDOFF.md) e [architettura/flussi](ARCHITECTURE-CURRENT.md). Le 238 voci storiche distinguono richieste dirette, ricostruzioni e proposte; non sono tutte requisiti attivi né tutte correzioni ancora da fare.

Lo [storico di stato fino alla build 76 e precedenti](STATUS-HISTORY-2026-11-04.md) è conservato senza usarlo come stato attuale.

## Ciclo CI separato

Implementati anteprima automatica e verifiche mirate manuali, con screenshot e selezione test tracciabile. Il percorso completo IPA è manuale; pipeline native storiche sovrapposte non partono più a ogni push. Nessuna modifica al codice app o ai deploy. Prima anteprima [41800947855](https://github.com/azeroualit-cloud/LifeOS/actions/runs/41800947855) passata: 11 test UI, 0 errori, 21 screenshot esportati; durata 20m39s. Cinque test locali della selezione e lint dei workflow passati. Focused e IPA completa non rieseguiti. Nessun difetto grafico dichiarato chiuso. Leggere [DEVELOPMENT-CYCLE.md](DEVELOPMENT-CYCLE.md).

## Correzione approvata Bloom H-GRID-01

Due colonne indipendenti con larghezza esplicita, immagini proporzionate e anteprime link tramite LinkPresentation (cache separata dalle note, fallback e timeout). Fixture sintetica di 122 contenuti misti; verifiche standard/testo grande previste. Stato: verificata al simulatore su fixture sintetica, accettazione visiva utente pendente. Ultima IPA invariata.

Verifica Bloom finale: run 41816351684 passato, 19 unitari e 4 UI senza errori, 16 screenshot esportati. Catture standard e testo grande controllate. Prove e limiti in [BLOOM-GRID-REVIEW.md](BLOOM-GRID-REVIEW.md). Accettazione pendente.

Aggiornamento 4 novembre: risultato visivo H-GRID-01 accettato tramite «ok, procediamo con la prossima correzzione». Prossima proposta: riconoscibilità e compattezza del modulo nutrizione in Dashboard; non ancora approvata né implementata. Accettazione globale per produzione invariata.

## Quick add nutrizione approvato

Render approvato, implementazione del pulsante + Nutrizione → pannello con quattro totali in grammi e kcal automatiche completata per la verifica. Storico mantenuto; nuovo inserimento per 100 g sospeso anche nell’editor Salute. Stato: compilazione/QA pending. Dettagli in [NUTRITION-QUICK-REVIEW.md](NUTRITION-QUICK-REVIEW.md). Nessuna nuova IPA o deploy.

- 2026-11-19 Web: rebase su UI build-75 (Piani gia presenti). Aggiunti v2 CSS, Admin, destinazione spesa Budget/Piano, selettore mese. Analisi estesa rimossa (build-75 ha la sua). Release worker: web/build-release.py (NON distribuito). Nessun deploy, nessun push.
- 2026-11-19 Web: design system v3 (web/ui.css, un solo foglio di stile applicato da web/apply-ui.py). Corretto un CSS rotto introdotto dal layer v2 (selettore #analysis-plus non chiuso). Nessun deploy, nessun push.
- 2026-11-20 Web: DEPLOY ESEGUITO da Nas (Worker `lifeos`, build SHA256 3E580C32..., "e online", verifica con dati reali ok). Push su codex/revision77 (50bf244). Dopo il deploy, in locale (non pubblicato): scala aurea per tipografia (12/14/16/19/22/26/31/36/42, pesi 400/650), spaziature (4/6/10/16/26/42/68) e raggi (6/10/16), tema chiaro con colori turno coerenti e badge scadenza leggibili, Admin senza "Invalid Date", colonne stipendio Budget adattive. Nuovo build SHA256 2C297840.... Nessuna IPA.
- 2026-11-20 Web (locale, non pubblicato): riepilogo stipendio alleggerito (solo 4 totali, voci in "Dettaglio voci"). Analisi: nuovo pannello "Previsione del patrimonio" interattivo (risparmio mensile con slider/valore/preset, orizzonte 6/12/24 mesi, linea "come ora" vs scenario, tabella scenari, eventi futuri da piani e obiettivi, tredicesima dicembre e quattordicesima giugno modificabili, tetto di spesa mensile). Impostazioni solo in localStorage del browser, nessuna modifica al backend. Build SHA256 2435C800...
- 2026-11-20 Web: le impostazioni della previsione (tredicesima, quattordicesima, risparmio scelto, orizzonte, mese di inizio statistica = luglio 2026 per il trasferimento) ora si salvano nel database D1: nuovi metodi Worker `getForecastSettings` / `saveForecastSettings` (web/forecast-api.js, record JSON in `os_meta`, chiave `web_forecast_settings_v1`, tabella creata se manca, nessuna migrazione). La stima del risparmio usa solo i mesi dal mese di inizio. Build SHA256 A0385690... Backend dell'app invariato, nessuna IPA.
- 2026-11-20 Web: nei form di spesa (nuova e modifica) nuovo grafico "Da dove vengono i soldi": barra e legenda per Budget del mese, Piano (con fondo prima e dopo), Impegno del mese, Risparmi, e rientri mensili per le spese da recuperare. Solo UI, nessuna modifica al calcolo del Worker. Build SHA256 592419FD...
- 2026-11-20: web Finanza - hero simmetrico, ciclo stipendio (donut), previsione semplificata (media entrate-uscite da luglio), categorie raggruppate, stipendi con/senza 13a-14a su anno solare (build A844ED78656A4A6F)
- 2026-11-20: Worker - utenze con quota attiva: il budget porta sempre la quota, la bolletta esce dai risparmi, nessun rientro in Libero (build 60EA595D16A0D810)

## In coda per dopo (app/Worker)
- Utenze con quota attiva: il budget porta sempre la quota, la bolletta esce dai risparmi, nessun rientro in Libero. Patch pronta: docs/QUEUE-utenze-quota.patch (toccherebbe anche l'app iOS, da fare con test su mesi di competenza multi-mese).
- 2026-11-20: web - sezioni Nutrizione (alimenti personali, modifica, import) e Bloom (libreria, categorie, import copia app senza allegati); nuove tabelle D1 web_foods, web_bloom_collections, web_bloom_items create al primo uso; sincronia con l'app in coda (build A00A1347AB24A56D)
- 2026-11-20: requisito GOLDEN-01 (proporzione aurea in tutta l'app) in DESIGN-SYSTEM.md e CLAUDE.md; Nutrizione/Bloom: pesi e dimensioni riallineati alla scala (build 5D01F22B2F513153)
- 2026-11-20: navigazione con un solo colore attivo (periwinkle chiaro del logo) (build 7CD62B6F77066BB5)

## 2026-11-20 - controlli locali pre-push (Claude)
- Worker reale (wrangler locale + D1 locale): 19 controlli E2E passati su alimenti/Bloom/admin; import Bloom ora tollerante (link non http, testi lunghi, date Apple) con elenco scartati.
- Patch utenze con quota attiva applicata a backend/utilities/competence.mjs e al bundle manual/build-75 (gitignored): il budget porta sempre la quota, la bolletta esce dai risparmi. Test competence 7/7.
- App: aggiunto "Esporta alimenti personali" (fileExporter JSON, formato NativeGenericFood) in NativeFoodPicker. Non compilato qui (Swift): verifica solo via CI su richiesta.
- Build web 6A6F1DE70C12276C, non distribuita.

## 2026-11-20 - movimento web (Claude)
- Solo front-end (app.html, ui.css): ingresso a cascata al cambio vista, barre macro che crescono, finestre con dissolvenza, sollevamento al passaggio su card, scorciatoia "/" per la ricerca in Nutrizione e Bloom. Durate 160/260/420 ms, rispetta prefers-reduced-motion. Backend e Worker invariati.
- Build web B7416C5C744226F6, non distribuita.

## 2026-11-20 - colori Apple e speso nel riepilogo (Claude)
- Palette accesa stile Apple (token + colori dei grafici), barra Speso/Rimane nel riquadro Budget rimanente, riquadri hero allineati. Solo front-end. Build web 3FF32DA66F612496, non distribuita.

## 2026-11-20 - mappa ad aree nei gruppi (Claude)
- Dove va lo stipendio: le voci dei gruppi sono una treemap (area = importo, intensita = peso, % dello stipendio di riferimento). Solo front-end. Build web D4E7610A7BEC282E, non distribuita.

## 2026-11-20 - palette stile Apple Salute (Claude)
- Palette morbida luminosa al posto dei colori di sistema saturi: viola a97be0, rosso f2546b, arancio f5a03c, verde 66cc70, blu 4f9be6. Solo front-end. Build web CAE8D4103FBA1A24, non distribuita.

## 2026-11-20 - mappa con colori pieni della dashboard (Claude)
- Treemap con gli stessi colori pieni di dashboard e ciambelle. Solo front-end. Build web 2E83ECE32D0071CD, non distribuita.

## 2026-12-05 - Finanza sito: recupero modificabile, conto unico, filtri a pillole (Claude)
- Popup Modifica movimento: blocco «Piano di recupero» (importo, mesi, primo mese, Togli il piano); totale limitato alla spesa. Campo Conto tolto (hidden, dati intatti) e colonna Conto tolta dalla tabella; filtri tipo a pillole. Solo front-end, nessuna modifica al Worker. L'app (Swift) non toccata: da valutare. Non deployato.

## 2026-12-05 - Nuovo piano sito: «Pago qualcuno?» (Claude)
- Il form Nuovo piano chiede prima se paghi qualcuno (sì: spesa stimata/anticipo → Impegni; no: fondo → Messo da parte). Solo front-end, non deployato.

## 2026-12-05 - Fix piano di recupero (Claude)
- Bug: il tetto «recupero ≤ spesa» si applicava a ogni cifra digitata nell'importo e abbassava il totale per sempre (digitando 1 poi 7 → 0,17 €/mese su Qoves). Ora si ricorda il valore scelto (data-want) e il tetto si applica solo al valore salvato. Il piano di Qoves va risistemato a mano (Ancora da recuperare = 97). Non deployato.

## 2026-12-06 - Sito Analisi: entrate/uscite per cassa, stipendi per competenza, mese di inizio (Claude)
- «Entrate e uscite» (Finanza Panoramica/Analisi) usa le date reali di accredito (da lifetime.incomeAudit): lo stipendio del 10 conta nel mese in cui arriva. Prima mostrava la competenza (nov = 10,86 €). Frasi senza percentuali impossibili («Spendi X € più di quanto entra»). Solo front-end, Worker e budget invariati.
- «Stipendi per competenza»: accredito entro il 15 = mese prima; i mesi senza cedolino si ricavano dagli accrediti. Non verificato su dati veri.
- Scelta «Statistiche dal mese» direttamente nelle due schede (un solo valore condiviso con Ritmo e previsione), non più rimando ad Admin. Non deployato.

## 2026-12-06 - Sito Finanza Panoramica ripensata (Claude)
- Mockup approvato da Nas («via», 6/12): 4 righe su 12 colonne. Riga 1: Budget rimanente, Saldo, Mese in corso (entrate meno uscite, stessi numeri del grafico), Prossimo stipendio (nuova; giorno dagli accrediti «Stipendio» con giorno ≤15, importo = mediana degli ultimi 6, è una stima). Riga 2: Dove va lo stipendio (7/12: barra unica + 6 righe con spiegazione + mappa invariata) | Ultimi movimenti (8) + Ritmo di spesa (5/12). Riga 3: Spese per categoria a barre, Prossime scadenze (nuova), Piani e messo da parte (nuova). Riga 4: Entrate e uscite (8/12) + Patrimonio (4/12).
- Dati delle schede nuove: solo plansV2 (quota, importo, fundCents = accantonato, endMonth, intervalMonths). I piani non hanno un giorno: le scadenze sono per mese. Se fundCents manca la scheda mostra quota mensile e mesi rimasti. Nessun dato inventato.
- Codice: overview(), finMonthCard/finNextSalary/finPlans/finDue in web/app.html; CSS «FINPAN-100» in web/ux100/ux100.css. La legenda a righe di «Dove va lo stipendio» vale anche per la pagina Budget (stessa funzione). Telefono: una colonna, ordine = ordine di lettura. Non deployato.
- Test: interface.mjs fallisce ancora solo su «Spesa order» (già prima); ux-smoke senza errori; popup del gruppo (clic su una riga della legenda) provato.

## 2026-12-07 - Sito Finanza e Analisi: media categorie, piani, stipendio, ritmo budget, griglia (Claude)
- Panoramica: «Prossime scadenze» sostituita da «Spese per categoria, media mensile» (menu «dal» = mese di partenza tra gli ultimi 12 chiusi, salvato in localStorage lifeos-fin-avg-from; un solo getFinanceCategoryPeriod(mese,12) in cache). Per ogni categoria: ora vs media con barre e scarto % (verde ≤ media, ambra ≤ +15%, rosso oltre).
- Piani e messo da parte: amountCents cambia significato per tipo (obiettivo/anticipo = totale, fisso = importo di ogni scadenza con ultima rateChange, utenza stimata = rata mensile, fondo = quota). La barra c'è solo dove c'è un traguardo; gli altri mostrano testo chiaro («paghi 1.320 € ogni 12 mesi · da parte 1.102 €», «stima 74 € al mese»). Prima «0 € di 550 €» e «1.102 € di 110 €» erano numeri di tipi diversi messi insieme.
- Prossimo stipendio: ora legge anche web `payroll` (riconciliazione stipendi, mesi ricostruiti dai cedolini) oltre a incomeAudit; giorno = tipico degli accrediti (default 10). Se mancano entrambi ma c'è uno stipendio medio, mostra «10 del mese» con importo medio. Causa vera sui dati reali NON verificata (nessun accesso): incomeAudit contiene solo accrediti Trade Republic.
- Budget rimanente: segno bianco «dove dovresti essere oggi» sulla barra; la parte oltre il segno ha lo stesso colore di stato ma scuro e a righe; legenda con importo di oggi e scarto dal ritmo.
- Analisi: griglia a 12 colonne da 1000 px (Ritmo|Fondo, Previsione 8 col + Patrimonio/Stipendi/Giorno a destra, Spese per categoria a 3 colonne). Nessun cambio al Worker. Mappa/gruppi categorie non toccati (brainstorming a parte). Codice: finCatAvg/finPlans/finNextSalary e strato lifeos-fin101-css in web/app.html.
## 2026-12-07 - Sito: Attività, Admin, Statistiche (Claude, richiesta di Nas)
- Attività: aprire «Completate» allunga solo la sua scheda (colonne `align-items:start`); lo stato aperto di «In attesa»/«Completate» si ricorda tra un aggiornamento e l'altro (`window.a101Open`); cestino 20px (prima il padding lo schiacciava a 8px); Info e «Liste» nella riga del titolo, alti 36px come + e Impostazioni (strato `lifeos-attivita101`). «Riordina» resta nascosto come prima.
- Admin › Tipi di evento rifatto (strato `lifeos-admin101-eventi`): griglia di tessere (icona colorata, nome, campi, numero eventi), modifica in popup (nome, icona, colore, interruttori, campi), Etichette e Persone come pillole sotto, nessun riquadro con scorrimento. Stessi dati e stesso salvataggio di et97 (barra «Salva» solo se c'è qualcosa da salvare).
- Admin «server momentaneamente occupato»: causa probabile, non verificata sul vero D1: `getAdminStatus` fa un `COUNT(*)` per tabella uno dopo l'altro; D1 gratuito limita le query per richiesta. Corretto in `web/admin-api.js` (una sola query UNION ALL) ma il Worker online usa il bundle esportato da Cloudflare: serve patcharlo (non fatto) e il sito riprova da solo una volta dopo 2 s (`lifeos-admin101-retry`).
- Statistiche: sparkline e pallini di «Dalla tua giornata» e delle tessere Panoramica tornano a colori (la regola grigia su `i` li spegneva; ora `--sc`), Panoramica con pallino multicolore dei tipi, titolo staccato dalle barre in Attività/Persone.
