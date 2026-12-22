# LifeOS web · pilota locale del 22 dicembre 2026

La candidata usa il sito esistente 573a73d2. La copia privata in `local-preview/source.html` è necessaria per ricostruirla. Tenere fuori da Git questa cartella, gli HTML generati, gli screenshot e lo ZIP. La procedura storica con `app.html` e `build.py` non genera questa anteprima.

## Sorgenti

- `core/api.js`, `state.js` e `navigation.js` gestiscono trasporto, stato iniziale e cambio vista. `core/index.js` espone i moduli ES tramite `bundle.mjs` ed esbuild. Il codice preesistente usa il ponte LifeCore.
- `ui/controls.css` raccoglie pulsanti e badge. `ui/patch.py` rimuove le dichiarazioni migrate e inserisce gli stili. `ui/motion/` separa conferme e odometer, inclusi focus e movimento ridotto.
- `features/nutrition/reader.js` isola le letture per giorno e il recupero degli obiettivi dopo errori. `micronutrients.js` centralizza riferimenti, validazione e lettura dei due formati.
- `features/nutrition/diary.js` crea e ridimensiona le voci e calcola le percentuali. `form.js` e `form.css` gestiscono il modulo. `features/bloom/categories.css` resta specifico di Bloom.
- `features/tasks/board.js` raggruppa le attività e unisce gli eventi di Roma. `board.css` e `layout.css` conservano la posizione nella cascata tramite `patch.py`.
- `features/finance/movements.css` mantiene il layout dei filtri Movimenti.
- `features/finance/categories.js` tratta catalogo e confronto regole. `patch.py` nello stesso percorso collega i controlli alla pagina esistente.
- `../scripts/site-preview1221.py` integra il pilota per ancore sul sorgente. `../scripts/offline-site.py` prepara originale e candidata con dati simulati. Il resto della pagina è ancora nel sorgente storico. Le 19 opzioni sono prove visive locali, senza garanzia di integrazione completa delle singole librerie.

## Verifica dalla radice

Servono Python 3, Node 24, Chrome e cronologia Git locale con 0531736 per il confronto. Impostare CHROME_PATH se Chrome è fuori dal percorso Windows standard oppure usare Chromium di Playwright.

```sh
npm ci --prefix web
python -B scripts/offline-site.py
node web/tests/verify-candidate.mjs
python scripts/check-design-system.py
```

Il runner imposta LIFEOS_PAGE e verifica lo SHA-256 dopo ogni suite browser. Aprire `local-preview/index.html` e usare “Confronta originale” per il confronto manuale.

| Test | Copertura |
| --- | --- |
| backend/bloom-foods/tests e core.test.mjs | SQLite isolato, identità, date, trasporto e calcoli |
| diary-worker.mjs, diary-browser.mjs, food-portions110.mjs | Chrome, dosi e obiettivi, risposta inversa simulata |
| tasks-board.mjs | HTML e riordino con 80 attività, eventi e ora legale |
| finance-controls.mjs | ritorno, filtri e annullamento sui due temi |
| finance-categories-local.mjs | catalogo, storico e regole |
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
