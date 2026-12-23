# LifeOS web · pilota locale del 22 dicembre 2026

- DIARY-WEB-CONFLICTS-1222: features/nutrition/mutations.js e patch-mutations.py proteggono modifica, dose, eliminazione e Undo con revisione effettiva del server. Test Chrome su candidata offline con node web/tests/diary-conflicts-browser.mjs web/local-preview/site-test.html e SQLite Worker locale. Non pubblicare senza backend atomico compatibile; Apple da integrare.

## Versione web 9fe1906c

Il primo rilascio 87e52941 integra i moduli descritti sotto e conserva gli effetti b06bb7eb. Il secondo aggiorna solo il carousel. Ricostruzione dalla revisione del rilascio con `python -B scripts/site-effects1222.py`. Impostare CHROME_PATH e verificare con `node web/tests/release-notes.mjs` e `node web/tests/diary-worker.mjs web/local-preview/site-test.html`. Aggiungere `--previous-worker` per provare il backend storico d39a925 su SQLite. Il backend di sync locale e il selettore dei 19 esperimenti restano esclusi.

## Effetti pubblicati il 22 dicembre

La versione Cloudflare b06bb7eb include da `ui/site-effects/` il contrasto, la rifrazione sui controlli flottanti, i pixel delle abitudini e Tegaki a 1,6×. Gli altri esperimenti restano locali. Conservare `local-preview/source.html` nella versione precedente al deploy. Dalla radice eseguire `python -B scripts/site-effects1222.py` per ricostruire site-release.html e site-test.html in local-preview, poi `node web/tests/site-effects.mjs` per la verifica Chrome offline. Su browser senza supporto alla rifrazione è previsto un effetto semplificato.

## Pilota locale

La candidata usa il sito esistente 573a73d2. La copia privata in `local-preview/source.html` è necessaria per ricostruirla. Tenere fuori da Git questa cartella, gli HTML generati, gli screenshot e lo ZIP. La procedura storica con `app.html` e `build.py` non genera questa anteprima.

## Checkpoint Dot isolato

Dashboard e pagina Nutrizione condividono il lettore diario e gli obiettivi. Test locale: `node web/tests/dashboard-nutrition.mjs web/local-preview/site-test.html` con Chrome. L'errore non diventa un pasto vuoto, Riprova e cambio giorno funzionano. I valori del telefono non numerici o negativi non sostituiscono gli obiettivi validi. Nessun deploy.

Il controllo mobile Altro e ora in `ui/navigation/more.js`, con test tastiera `node web/tests/mobile-navigation.mjs web/local-preview/site-test.html`. Il focus passa al titolo della pagina selezionata e il monitoraggio delle classi e limitato alle sezioni della navigazione.

Il ranking Finanza e in `features/finance/trend.js`: richiede ultimo mese chiuso e almeno due mesi precedenti consecutivi con dati, senza sostituire i mesi mancanti. Test `node web/tests/finance-trend-relevance.mjs web/local-preview/site-test.html`. Il grafico storico resta disponibile.

Il modello avvisi ricorrenti Dashboard e in `features/finance/recurring-alerts.js`; prova browser `node web/tests/recurring-relevance.mjs web/local-preview/site-test.html` e test Node `node --test web/tests/recurring-alerts.test.mjs`. Non modifica notifiche, riferimento configurato o dati.


Baseline adattiva: `features/finance/historical-reference.js` e solo adapter proposto, non implementato nel servizio o negli avvisi. `node --test web/tests/historical-reference.test.mjs` esegue il report storico v1 su SQLite sintetico e prova che rifiuta copertura non attestata; per usare la baseline serve contratto produttivo con ID stabile, mesi completi e stesso scope. Anteprima non inventa somme: `node web/tests/recurring-preview.mjs web/local-preview/site-test.html`.


Scoperta categorie Finanza: `trendGroups` in features/finance/trend.js raggruppa solo l elenco di selezione usando il catalogo attuale; conserva le categorie storiche. Test Chrome `node web/tests/finance-trend-groups.mjs web/local-preview/site-test.html` a quattro viewport e test Node dedicato.


Editor Bloom in features/bloom/editor.js e editor.css; il modulo lascia invariato il payload originale, testo e appunti distinti. Test `node web/tests/bloom-note-editor.mjs web/local-preview/site-test.html` su quattro viewport con readback SQLite isolato. Markdown e concorrenza restano verifiche separate.

## Sorgenti

- `features/nutrition/availability.js` distingue caricamento, errore e giorno vuoto. `tests/diary-worker.mjs` controlla il recupero giornaliero e del periodo senza richieste ripetute.

- `core/api.js`, `state.js` e `navigation.js` gestiscono trasporto, stato iniziale e cambio vista. `core/index.js` espone i moduli ES tramite `bundle.mjs` ed esbuild. Il codice preesistente usa il ponte LifeCore.
- `ui/controls.css` raccoglie pulsanti e badge. `ui/patch.py` rimuove le dichiarazioni migrate e inserisce gli stili. `ui/motion/` separa conferme e odometer, inclusi focus e movimento ridotto.
- `features/nutrition/reader.js` isola le letture per giorno e il recupero degli obiettivi dopo errori. `micronutrients.js` centralizza riferimenti, validazione e lettura dei due formati.
- `features/nutrition/diary.js` crea e ridimensiona le voci e calcola le percentuali. `form.js` e `form.css` gestiscono il modulo. `features/bloom/categories.css` resta specifico di Bloom.
- `features/dashboard/summary.js` riusa solo i tracciati SVG del giorno. I valori vengono ricalcolati e passati all’odometer condiviso.
- `features/calendar/grid.js` raggruppa appuntamenti, eventi personali e attività e genera le celle senza ricostruire il DOM due volte.
- `features/nutrition/period.js` calcola le medie per nutriente sui giorni con valori, distinguendo lo zero dai dati assenti. Gestisce anche le risposte fuori ordine.
- `features/tasks/board.js` raggruppa le attività e unisce gli eventi di Roma. `board.css` e `layout.css` conservano la posizione nella cascata tramite `patch.py`.
- `features/finance/movements.css` mantiene il layout dei filtri Movimenti.
- `features/finance/categories.js` tratta catalogo e confronto regole. `patch.py` nello stesso percorso collega i controlli alla pagina esistente.
- `../scripts/site-preview1221.py` integra il pilota per ancore sul sorgente. `../scripts/offline-site.py` prepara originale e candidata con dati simulati. Il resto della pagina è ancora nel sorgente storico. Le 19 opzioni sono prove visive locali, senza garanzia di integrazione completa delle singole librerie.

## Confronto delle varianti grafiche

La copia locale parte da “Le tue scelte”. “Prima” toglie gli effetti sulla stessa pagina, “Dopo” li riattiva e “Confronta originale” apre la copia storica. Le descrizioni e i punti di confronto sono in `preview-guide.js`, gli effetti in `preview-effects.js` e `preview-effects.css`. Le 19 voci sono esempi ispirati ai riferimenti. Solo le librerie nel pacchetto locale vengono eseguite.

La luce automatica riprende il colore del valore in ciascuna scheda. Il selettore applica una tinta temporanea, senza modificare le preferenze personali. Il vetro interessa i comandi di navigazione e ricerca. La carta resta nella lista Da fare e i pixel nella scheda Abitudini. GSAP e Tegaki rispettano Movimento ridotto.

## Verifica dalla radice

Servono Python 3, Node 24, Chrome e cronologia Git locale con 0531736 per il confronto. Impostare CHROME_PATH se Chrome è fuori dal percorso Windows standard oppure usare Chromium di Playwright.

```sh
npm ci --prefix web
python -B scripts/offline-site.py
node web/tests/verify-candidate.mjs
python scripts/check-design-system.py
```

Per aggiornare anche lo ZIP locale dopo la generazione della pagina, eseguire `python -X utf8 scripts/package-offline-site.py`. Questo comando esegue il runner, verifica le protezioni offline e confronta gli HTML archiviati con quelli provati. Lo ZIP contiene solo le due pagine, le licenze e le istruzioni.

Aprire la copia locale e scegliere “Prova 2 → 3 capsule”. Il test usa la prima voce di `diary-capsules.json` riportata a oggi. In Integratori modificare la dose da 2 a 3. Con gli obiettivi 350 e 1.400 mg, Mg passa da 20% a 30% e K da 15% a 23%. “Esci dalla prova” torna ai dati demo generici con obiettivi diversi. Nessun dato personale viene letto o sincronizzato.

Il runner imposta LIFEOS_PAGE e verifica lo SHA-256 dopo ogni suite browser. Aprire `local-preview/index.html` e usare “Confronta originale” per il confronto manuale.

| Test | Copertura |
| --- | --- |
| backend/bloom-foods/tests e core.test.mjs | SQLite isolato, identità, date, trasporto e calcoli |
| diary-worker.mjs, diary-browser.mjs, food-portions110.mjs | Chrome, dosi e obiettivi, risposta inversa simulata |
| rome-dates.cjs, diary-web110.mjs | confronto di 3.000 istanti, cambio settimana, anno e giorno bisestile |
| dashboard.mjs, calendar.mjs | confronto grafica e contenuti con il sito, benchmark HTML, giorno selezionato e Movimento ridotto |
| tasks-browser.mjs, task-retention.mjs | creazione, completamento e riapertura in Chrome, conservazione su SQLite isolato del Worker storico |
| tasks-board.mjs | HTML e riordino con 80 attività, eventi e ora legale |
| finance-controls.mjs | ritorno, filtri e annullamento sui due temi |
| alerts-browser.mjs | soglie Benzina equivalenti, attivazione e disattivazione, conservazione del trend |
| finance-categories-local.mjs | catalogo, storico e regole |
| preview-guide.mjs | confronto, tinta, pannello mobile, ripetizione e movimento ridotto |
| offline-site.mjs, shared-ui.mjs | viste e confronto a 390 e 1366 px, propagazione dei token |
| design-controls.mjs, design-layout.mjs, design-motion.mjs | controlli, modulo mobile, focus, cifre e benchmark DOM |

Per la verifica Apple eseguire NativeFoodDiarySyncTests e NativeNutritionHistoryUITests su Xcode con la risorsa condivisa `native-next/Tests/Fixtures/diary-capsules.json`. Le prove browser non eseguono Swift.

---

# Revisione 25 ottobre 2026

Accento blu, superfici scure e attività completate conservate nelle sezioni Attivo/In attesa. `npm run test:tasks` esegue le funzioni reali del Worker contro SQLite isolato (Node 24); `npm test` include regressioni di ordinamento, riapertura e contrasto del testo. Il backend ora differisce dalla baseline storica descritta sotto: rimozione della cancellazione automatica dopo cinque giorni e migrazione additiva section_status. Non distribuito. Il calendario continuo e i comandi inline sono implementati nel client nativo; il calendario web resta invariato.

---

# Webapp Life OS

`worker.mjs` conserva il backend del sorgente fornito il 17 ottobre 2026; `app.html` è il suo APP_HTML leggibile. Modificare HTML e rigenerare la costante prima del deploy. Non distribuire con nuovi binding: il worker `lifeos` deve mantenere DB, segreti e Cloudflare Access esistenti.

Allineamento: palette platino, tipografia e target44; Finanza aperta con Budget / Extra / Spesa, dettagli Budget separati, grafici in Analisi, riepilogo annuale e Sankey storico rimossi dalla navigazione. Calendario uniforme senza fondi weekend, selezione sul numero. Motion ridotto rispettato.

Analisi conserva per ora i grafici esistenti; previsione patrimonio, stipendi per competenza e aggregazione categorie 3/6/12 mesi richiedono un successivo allineamento funzionale. Non presentare questa revisione come parità funzionale completa. Deploy Cloudflare non eseguito finché accesso e confronto con sorgente live non sono disponibili.

## Verifica locale

`npm ci` poi `npm run build` e `npm test` nella cartella `web`. Browser Chromium richiesto (`CHROMIUM_PATH` se diverso da `/usr/bin/chromium`). Playwright è fissato nel lockfile. Il test usa soltanto fixture locali: verifica navigazione Finanza/Budget/Analisi/Calendario, posizione Spesa, assenza di overflow a 320/375/1280 px e Riduci movimento. Non esegue scritture reali e non certifica la connessione al D1 live.

Anteprime dark a 375 px: `previews/finanza.png`, `previews/calendario.png` (dati simulati). Il pulsante `+` contestuale è nell’intestazione; il web usa blur CSS con fallback, non le API Liquid Glass native.

Backend del file allegato, esclusa la costante APP_HTML: SHA-256 `b2608965c3838aa332ecb6c6015333ebd917508955cd5d7a3533ca2989e8e6ec`. Verificato identico dopo la modifica. Prima del deploy confrontare il sorgente live con questa baseline per conservare eventuali aggiornamenti successivi; mantenere autenticazione, binding D1 e segreti. Il token Cloudflare non è presente nel runtime corrente.

Anteprima Markdown Bloom opzionale: `features/bloom/markdown.js` crea nodi DOM testuali, link HTTP(S) espliciti, nessuna immagine; persistenza testo originale non cambia. Test `node web/tests/bloom-markdown.mjs web/local-preview/site-test.html`.

Azioni principali mobile in `ui/controls.css`: unico token `--ui-target`, focus, densita desktop invariata; navigazione data Diario in gruppo intrinseco. Il test `node web/tests/shared-action-targets.mjs web/local-preview/site-test.html` apre 5 viste reali in quattro viewport, verifica propagazione, sovrapposizione, hit e focus.

Nutrizione dettaglio: `features/nutrition/hierarchy.css` rialloca larghezza solo quando aperto Tutti i micronutrienti; chiusura restituisce layout. Test `node web/tests/nutrition-hierarchy.mjs web/local-preview/site-test.html` 4 viewport, testi lunghi e distinzione valori.

Calendario eventi personali: `features/calendar/personal-badge.css` unica tinta/glifo tra mese, dettaglio, pennello e dialogo; `grid.js` conta anche gli eventi personali nel nome accessibile. Test `node web/tests/calendar-personal-badges.mjs web/local-preview/site-test.html`.

Avvisi composti: `features/alerts/rule-draft.js` valuta solo campioni espliciti in bozza, `draft-panel.js` e CSS laboratorio non persistente; gate di schema e dati in `features/alerts/README.md`. Test `node --test web/tests/alert-draft.test.mjs` e `node web/tests/alert-draft-browser.mjs web/local-preview/site-test.html`.

Performance selezione Bloom: `features/bloom/patch-selection.py` limita observer al suo contenitore. `node web/tests/bloom-observer-scope.mjs web/local-preview/site-test.html` verifica 250 note/10 render x 3 viste senza visite fuori sezione e selezione ancora attiva; `--audit` misura la candidata senza assert.

Performance info Finanza: `features/finance/patch-info-observer.py` osserva solo Movimenti/Budget/Analisi con debounce locale. `node web/tests/finance-observer-scope.mjs web/local-preview/site-test.html` misura zero visite fuori Finanza e verifica espansione note e selettore categoria; `--audit` misura senza assert.

Riepilogo settimanale Nutrizione: `features/nutrition/week.js` coalesca letture in-flight per settimana e scarta risposte obsolete, `patch-week.py` collega invalidazione e riprova. Test `node --test web/tests/nutrition-week.test.mjs` e `node web/tests/nutrition-week-reader.mjs web/local-preview/site-test.html` (flag `--audit` per misurare il comportamento precedente).

Odometer riusato: `ui/motion/odometer.js` e `patch-design-motion.py` marcano calorie/macro giornalieri, con contesto e reset privacy/navigazione; `node web/tests/nutrition-odometer.mjs web/local-preview/site-test.html` verifica movimento cifra singola e guardie reali.

Gesti Attivita: `features/tasks/patch-drag.py` protegge vita del gesto e annullamento; `node web/tests/task-touch-lifecycle.mjs web/local-preview/site-test.html` e `node web/tests/task-swipe-lifecycle.mjs web/local-preview/site-test.html` provano touch reale emulato e tastiera senza dati reali.

Navigazione condivisa: ui/navigation/active-tabs.js sincronizza aria-current e strip orizzontali solo in presenza di mutazioni pertinenti; test con node web/tests/navigation-observer-scope.mjs web/local-preview/site-test.html e --audit per misurare la baseline. Non confondere con ui/navigation/more.js che gestisce il menu mobile.

Focus condiviso in ui/controls.css: --ui-focus-width e --ui-focus-gap per i controlli storici migrati, con variante interna. Test node web/tests/shared-focus-ring.mjs BASELINE_HTML CANDIDATE_HTML verifica stile predefinito e propagazione su sei aree; non modifica gli accenti specifici delle feature.

Novita web: web/ui/release-notes.py contiene release ID, slide e guardia di presentazione dell'artifact. node web/tests/release-notes.mjs verifica release e guarded offline. Il popup non viene mostrato o segnato visto nell'anteprima protetta; la pubblicazione necessita ancora delle verifiche/approvazioni del publisher e del servizio associato.


## Liquid Glass floating-only

Shared vendor engine `ui/glass/vendor/` (pinned MIT 1.0.2), `controller.js` explicit floating eligibility/cleanup, `surfaces.css` shared material and spring tokens, `patch.py` replaces previous optics without touching artwork or business logic. Build and verify with `python -X utf8 -B scripts/site-effects1222.py`, `node web/tests/site-effects.mjs`, and `node web/tests/glass-global.mjs BASELINE_GUARDED_HTML CANDIDATE_GUARDED_HTML`. Read [exact evidence](../docs/DOT-GLASS-FLOATING-1223.md).
