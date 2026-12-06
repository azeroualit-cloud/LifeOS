# Lag scrittura note Bloom - analisi (6/12/2026)

Stato: analisi dal codice, NON ancora misurata in ms (nessun Swift/iPhone nel container). Misure da fare in CI/Playwright.

## Domanda: si salva a ogni carattere?
No, né in app né sul sito. Il testo vive in @State (app, NativeBloomComposer) o nel form HTML (sito). Il salvataggio parte solo dal tasto Salva/spunta.
Quindi il lag mentre si scrive non viene dal salvataggio. Va cercato in: tastiera/TextEditor dentro un Form (app) e nel dopo-salvataggio.

## Cosa succede al tocco su Salva (app, NativeBloomStore.save/commit, tutto sul main actor)
1. hydrated(record): rilegge dal disco e ricodifica base64 tutti gli allegati della nota.
2. preview(JSONEncoder().encode(validation)): codifica e rivalida la nota.
3. externalize: ricalcola SHA256 degli allegati e li rilegge dal disco per verifica.
4. commit: confronta TUTTE le note con le vecchie (O(n)), poi JSONEncoder su TUTTO l'archivio e scrittura atomica con completeFileProtection di index.json.
5. onLocalChange -> soon() -> sync col Worker (Task subito, senza debounce; più salvataggi ravvicinati = again=true).
Costo stimato: cresce con numero note e allegati; con migliaia di note è il collo di bottiglia (ipotesi, da misurare con os_signpost).

## Sito
nbSaveItem: workerRequest("saveBloomItem") poi nb.bloom = null; renderBloom() -> rifà getBloom (intera libreria) a ogni salvataggio. 2 round trip in serie + HTML intero rigenerato. Il dialog si chiude solo dopo la risposta del Worker.

## Ottimizzazioni senza effetti visibili (proposte)
- App: scrittura index.json su coda seriale in background, con coalescing (un solo write per raffica), flush su scenePhase background. archive in memoria resta immediato.
- App: diff O(n) solo sull'id salvato; validazione/hash allegati solo se gli allegati sono cambiati.
- App: debounce 1,5 s di soon() per i salvataggi ravvicinati.
- Sito: chiusura dialog subito (optimistic), aggiornare la lista in locale, ricarico in background.
## Editor minimal (da mockup prima/dopo)
Titolo + testo a pagina intera, niente Form; salvataggio automatico con debounce ~600 ms e al chiudere; categorie/link/allegati dietro un pulsante.

## Misure (CI, simulatore iPhone, NativeBloomSaveTimingTests, mediana di 5 Salva)
- 100 note (117 KB): 3,5 ms
- 1.000 note (1,2 MB): 24 ms
- 5.000 note (5,9 MB): 89 ms (55 ms solo codifica JSON dell'archivio)
Conclusione: il Salva locale non è il lag con librerie normali. Il resto è sync e ricarico sul sito (rete, da misurare nel browser di Nas).

## Fatto (nessuna IPA, nessun deploy)
- App: sync Bloom con debounce 0,8 s (NativeOnlineSync.soon).
- App: autosalvataggio nell'editor (600 ms dopo l'ultima modifica e alla chiusura, "Salvo…/Salvato", nota vuota non salvata).
- App: editor a pagina intera (titolo grande, testo libero) e barra sopra la tastiera (Link, File, Foto, Fine).
- Sito (ramo claude/lag-note-site): Salva aggiorna solo la nota cambiata, niente ricarico libreria.
- Test: NativeBloomSaveTimingTests; il test NativeStoreTests:198 è rosso da prima, non c'entra.
- Mockup: /mnt/project-files/lag-note/ (editor prima/dopo, 15 varianti di scheda).
Aperto: scrittura su disco in background (guadagno solo oltre ~1.000 note); mostrare l'anteprima link/immagine dentro l'editor (mockup B-D).
