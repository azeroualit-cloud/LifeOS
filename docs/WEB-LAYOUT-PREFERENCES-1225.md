# Personalizzazione della vista web (incremento 25/12/2026)

**Richiesta utente 07:17:** poter modificare «dati visualizzati grid ecc» direttamente dal sito, così da evitare nuovi push per ogni piccola scelta. Estende l'obiettivo già registrato SITE-LAYOUT-CONFIG-2026-11-25: questo incremento riguarda esclusivamente il sito, non modifica la barra o il layout iPhone. Sviluppo isolato, nessun deploy/push e nessun dato reale.

## Contratto e risultati
- Dashboard: ordine/visibilità dei quattro indicatori e dei due riquadri, limite colonne per ciascuna griglia, densità standard/compatta.
- Nutrizione (Diario): ordine/visibilità delle zone, schede riepilogo, schede Alimenti/Integratori/Stack e dei cinque valori macro; limite colonne delle zone e macro, densità. Catalogo e Statistiche mantengono le proprie interfacce; valori e calcoli non cambiano.
- `Personalizza vista` accessibile direttamente nella pagina. Trascinamento + frecce da tastiera/touch tramite ReorderList; bozza, salvataggio, riprova, scarta, reset predefiniti. Visualizzazione predefinita durante lettura non disponibile; scritture bloccate se manca la risposta autorevole, sessione diversa, bozza stale o modifica in corso.
- `GET/POST /api/v2/settings/web-layout?page=dashboard|nutrition`, chiavi `web-layout-v1:<page>` in `web_settings`: owner scope e token CAS esatti, body bounded, allowlist gruppi/card/colonne/densità, nessuna query o CSS arbitrario. Idempotenza del retry, niente scrittura su GET. Nessuna migrazione D1 o modifica a `app-layout`, dati alimentari/finanziari/attività. Ogni pagina indipendente. In modalità recovery il GET è ammesso ma il POST bloccato.
- Il registro neutrale `contracts/web-layout-spec.mjs` è la fonte unica. `node scripts/sync-web-layout-contract.mjs` genera copie runtime e tipi in entrambi i moduli; il build web e la suite backend verificano l’uguaglianza esatta, senza importare codice backend dal frontend o viceversa. `useWebLayout`, `LayoutSettings`, `LayoutGrid` sono i soli adattatori riutilizzabili. Le colonne sono il massimo desiderato, non una larghezza fissa: profili comuni metric/panel/rail/macro/stack preservano il reflow. Nessuna impostazione di layout cambia sorgente dati o regole.

## Secondo incremento: altre cinque route
- Finanza: Patrimonio/Budget in griglia, indicatori Trade Republic e flussi di cassa, ordine/visibilità/colonne; comandi e collegamenti principali restano nella navigazione.
- Analisi: ordine/visibilità di focus/trend/riepilogo, densità; periodo, filtro, avvisi di registro incompleto, impostazioni previsionali e storico restano accessibili.
- Salute: indicatori, grafico e dettaglio osservazioni, densità/colonne; selettori e TDEE intatti.
- Attività: densità e limite colonne dei gruppi dinamici, nessuna categoria o azione nascosta. Calendario non modificato.
- Bloom: densità e scelta anteprima nella lista; editor, ricerca, collezioni e strumenti non nascosti.
- Stesso contratto, endpoint e CAS invariati: nuovi documenti indipendenti `overview`, `analysis`, `stats`, `activities`, `bloom`.

## Estensione alle restanti route (7)
1. Aggiungere solo ID/etichetta/gruppo nel registro e il tipo route compatibile; mappare i componenti già esistenti in `LayoutGrid` e usare `useWebLayout`/`LayoutSettings` nella pagina. Evitare CSS o API di persistenza copiati per route; usare i profili griglia comuni.
2. Finanza/Analisi/Budget/Piani/Movimenti: pannelli riepilogo, grafici e campi visualizzati; mantenere filtri e comandi di modifica sempre accessibili, non alterare colonne/valori del dominio. Salute: metriche/carte e densità. Attività/Calendario: pannelli agenda/riepilogo, non nascondere le azioni principali o il selettore data. Bloom: riquadro lista/detail layout e metadati mostrati, editor sempre accessibile. Avvisi: riepilogo/regole/log. Categorie e Guida: pannelli di lettura opzionali; convalide, navigazione e comandi principali restano stabili.
3. Versionare il contratto quando muta una route già configurata (merge ID nuovi/default, disattivazione ID ritirati, non sovrascrivere versioni sconosciute). Non accettare codice/CSS/ID arbitrari dal DB. Richiedere prove su preferenze esistenti, mancanti, reset, concorrenza, errori, keyboard/touch, 320/375/1440/1792; confronto dei valori prima/dopo.
4. Opzionale in fasi successive: preferiti micronutrienti, preset cromatici da token, dimensione per card e ordinamento cross-group, layout iPhone tramite contratto separato compatibile. Non dichiarati implementati in questo incremento.
