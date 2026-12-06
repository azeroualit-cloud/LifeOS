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
