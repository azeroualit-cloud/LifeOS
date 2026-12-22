# Handoff Dot → Codex · LifeOS · 22 dicembre 2026

**Solo locale. Nessun push, deploy, workflow remoto o IPA.**



## Ultimo snapshot coordinato

Leggere prima DOT-COMBINED-LATEST-1222.md: fonte finale 34fe783 (precedente e3b8c12 conservato), 77 Node, 7 Python, 36 browser al secondo giro completi; prima transizione boundingBox diario fallita e registrata. Native-next esattamente uguale al test isolato Xcode 26.3: 86 passati, 0 falliti/saltati, run 51171266858. Push test-only autorizzato, nessun rilascio. Gate D1/relay, Safari, iPhone fisico/HealthKit ancora aperti; checklist DOT-RELEASE-DEVICE-CHECKLIST-1223.

## Snapshot coordinato separato

Leggere `DOT-COMBINED-RESUME-1222.md`: merge isolato b630186, 71 Node, 7 Python, 24 browser verdi; native non compilato, D1 e recupero duraturo dopo ricevuta persa restano aperti. Il ramo web-night non e stato sostituito. Originale Codex dirty preservato.

## Checkpoint finale locale verificato (sostituisce tutti i checkpoint precedenti)

- Ramo `dot/web-night-1222`, sorgente `f242c1ce3cf887c7f22dd16b36f57ccac250ac3e`, release SHA256 `885a7dd575a231a4c38d7ddcccf3c76f5244c80e2b253b1e144c4c15782fe5ee`, test offline SHA256 `f90ff8227531b8db8b6d26ae8854d28d25b13bcba2fb76927e68f704bc2d755`. Entrambi congelati, test SHA controllato dopo ogni invocazione e coppia invariata alla fine. 58/58 Node, 7/7 Python preflight, 23 invocazioni browser/fixture tutte verdi sullo stesso sorgente e coppia artefatti. Incluso calendario.mjs sulla candidata (il sorgente privato precedente non avvia offline, confronto precedente timeout). Nessuna pubblicazione.
- Ultimi incrementi: `823a644` dettaglio micronutrienti rialloca contenuto 408->708 px a 1440, 3 colonne e valori mg/% distinti, 30 voci; `b2f0a17` Admin categorie con capacità negoziata e conferma CAS, preserva bozza su rifiuto, pending e ricevuta malformata, server precedente senza controllo versione dichiarato; `d0b0117` risolve race modal detach riprodotta (prima suite b339e8cf fallita), zero nuove scansioni body e test deterministico; `f242c1c` icone personali calendario coerenti e conteggio accessibile. Nessun prototipo stable-ID, delta o clock attività incorporato.
- Comandi esatti: `python -B -m unittest discover -s scripts -p test_site_effects1222.py`; `python -B scripts/site-effects1222.py` senza publish; `node --test backend/bloom-foods/tests/*.test.mjs web/tests/core.test.mjs web/tests/diary-mutations.test.mjs web/tests/recurring-alerts.test.mjs web/tests/historical-reference.test.mjs web/tests/finance-trend-groups.test.mjs`. Chrome `node web/tests/<nome>.mjs web/local-preview/site-test.html` per dashboard-nutrition, mobile-navigation, diary-conflicts-browser, diary-worker, design-controls, design-layout, finance-trend-relevance, finance-categories-local, alerts-browser, recurring-relevance, recurring-preview, finance-trend-groups, bloom-note-editor, bloom-markdown, shared-action-targets, nutrition-hierarchy, category-admin-ack, modal-observer, calendar-personal-badges, calendar. Inoltre diary-worker --previous-worker, dashboard.mjs source.html + site-test.html, release-notes.mjs.
- Codex originale separato HEAD `c370b25694fbffabd5b1557b181950a4d3291383`; dopo ultimo turno bloccato quota, checkout **non pulito**: backend/bloom-foods/bloomfoods.mjs, native-next/Sources/NativeFoodDiarySync.swift, native-next/Tests/NativeFoodDiarySyncTests.swift modificati, backend/bloom-foods/tests/diary-initial-import.test.mjs non tracciato. Il turno Codex riportava 48 test locali passati, XCTest preparati, verifica risposte incomplete/recovery ancora in corso. Non sovrascrivere/stash/reset/merge sul suo checkout mentre è incompleto; ripresa heartbeat già concordata. Dot non ha toccato il checkout. Integrazione soltanto dopo checkpoint Codex e confronto selettivo su worktree diversa; ripetere i test sul sorgente combinato e non certificare Xcode, Safari, D1 o live. Nessun push/deploy/workflow/IPA o dati reali.

## Incrementi dopo il checkpoint notte

- `a1c4a05` Bloom: anteprima Markdown parziale, opzionale, costruita solo da DOM testuale; il testo originale, link e appunti restano distinti. `bloom-markdown.mjs` verde 4 viewport/2 temi, ostile HTML/JS/data/image inerte, readback SQLite. `a64d5e6` preflight mantiene la coppia di file precedente se build/validazione fallisce (7 Python). Sul candidato a64d5e6 HTML 33b666b995944a7e845ee979bb5361f86708a1046ec77082dc65fb6c6db24835: 57/57 Node, tutte 17 invocazioni browser/fixture e 7 Python verdi. Nessun deploy.
- Incremento azioni condivise: 54b75adbd20441461b71fcf26d512b97b14d35a510e756738e641ec644b58d05 HTML. `shared-action-targets.mjs` verde 4 viewport/2 temi; 44->50 token, target reali, focus, frecce data allineate, desktop invariato. Riprovati dashboard-nutrition, diary-worker, alerts-browser, bloom-note-editor, design-controls, design-layout, finance-categories-local e tutti verdi. Prima integrazione finale, rilanciare suite completa sullo SHA esatto. Codex originale prosegue sul nativo. Nessuna modifica alle notifiche reali/HealthKit o deploy.

## Checkpoint notte 22 dicembre (sostituisce le indicazioni di ripresa sotto)

- Ramo web indipendente `dot/web-night-1222`, worktree `C:/Users/anass/lifeos/LifeOS-dot-night-1222`, sorgente combinato `99ec65e` (base condivisa con Codex `308e034`). HTML SHA256 `872852d4766256a49a213f0edee0eb18d078729dc281287e65661432d0446b7c`. Include ricorrenti corretti, riferimento storico non attivato senza copertura, gruppi dinamici e editor Bloom; include il catalogo con guardia atomica e validazione del commit `a2517c5` (applicazione locale `99ec65e`).
- Test eseguiti sul candidato: `python -B scripts/site-effects1222.py` senza publish; 57/57 Node (`backend/bloom-foods/tests/*.test.mjs`, `web/tests/{core,diary-mutations,recurring-alerts,historical-reference,finance-trend-groups}.test.mjs`). Prove browser con `CHROME_PATH` e `web/local-preview/site-test.html`: dashboard-nutrition, mobile-navigation, diary-conflicts-browser, diary-worker (corrente e --previous-worker), design-controls, design-layout, finance-trend-relevance, finance-categories-local, alerts-browser, recurring-relevance, recurring-preview, finance-trend-groups, bloom-note-editor. Inoltre dashboard.mjs (source.html + site-test.html) e release-notes.mjs; tutte verdi. Nessun test D1 reale, Safari o Xcode. L'HTML e il backend aggiornato vanno rilasciati insieme, altrimenti il vecchio Worker ignora expectRevision.
- Admin categorie: il Worker accetta `expectModified` facoltativo e verifica atomicamente, ma il modulo web attuale NON lo invia e non controlla `saved:false`. Risolvere il client esplicitamente con handshake/versione sicura nel rilascio coordinato; non dichiarare protezione client completa. Nessun aggancio nativo o riscrittura storica. Scope/completezza e ID stabile ancora assenti; nessun avviso adattivo attivato. Il prototipo stabile-ID `af4211c`, il delta diario `3b8b95c` e la parita orari attivita `09c6c15` restano separati, non integrati. Rischi di compatibilita e D1/documentazione ante rilascio.
- Codex originale separato: lavoro realmente concluso a `c370b25` con checkout pulito, 25 commit avanti rispetto al remoto; ha integrato la base `308e034`, separato revisioni server/HealthKit e trattato conflitti modifica/cancellazione; 45 test web/SQLite e 19 XCTest preparati, non eseguiti su Xcode. Proseguimento inizializzazione sync/concorrenza di competenza Codex, heartbeat coordinato. Non sovrascrivere questo lavoro. Verificare nuovamente HEAD/diff/stato prima di integrare; il ramo notte non e un fast-forward dall'attuale Codex. Integrare in worktree dedicata dopo confronto delle modifiche, mantenendo entrambi i rami; rieseguire la suite sulla coppia risultante (incluso Xcode dove disponibile). Nessun push/deploy/workflow/IPA o scrittura dati reali.

## Base e rami

- Checkout originale Codex: `C:/Users/anass/lifeos/LifeOS`, ramo `codex/lifeos-109-integration`, HEAD verificato `988d2be18b876cd72ba670f6c78d893118628fb9`, pulito, 17 commit avanti rispetto al remoto. Non è stato modificato.
- Ramo candidato: `dot/lifeos-integrated-1222`, worktree `C:/Users/anass/lifeos/LifeOS-dot-1222`.
- Sorgente integrato conflitti/UI `5af90b065156da4417bc3d05f16f32b55d788a50`, verificato insieme: Dashboard, Altro mobile, atomicità Worker, revisione e Undo web. Checkpoint documentale `50eb32dcfd3ba4ff89fb43513a6742b614c1b420`.
- Ultimo sorgente candidato `71f5423772d6da81418ced85b76a2190cdb06f28`: anche modello ranking Finanza separato e corretto. SHA256 HTML `1de4181888c2e9fd626a80518f0aab54621d50104c53f93c199bbcb61c86e61c`. Questo handoff è un commit esclusivamente documentale sopra tale sorgente.

## Verifiche

Da worktree candidato, con Node, Python e Chrome già disponibili localmente; copie private `web/local-preview/source.html` e `original.html` ignorate da Git. Non trasferire i dati.

- `python -B scripts/site-effects1222.py` senza --publish. Se il sorgente privato cambia, ricostruire sul nuovo SHA, non sostituirlo con una copia vecchia.
- `node --test backend/bloom-foods/tests/*.test.mjs web/tests/core.test.mjs web/tests/diary-mutations.test.mjs`: 43/43 passati.
- Impostato CHROME_PATH; eseguiti i test con `node web/tests/<nome>.mjs web/local-preview/site-test.html`: dashboard-nutrition, mobile-navigation, diary-conflicts-browser, diary-worker (corrente e --previous-worker), design-controls/layout. Dashboard test SVG/privacy/odometer: `node web/tests/dashboard.mjs web/local-preview/source.html web/local-preview/site-test.html`. Release notes: `node web/tests/release-notes.mjs`, 390/1366.
- Sul nuovo sorgente Finanza: finance-trend-relevance (rosso prima, verde dopo: nessun ranking obsoleto o baseline con lacuna, grafico preservato), finance-categories-local, alerts-browser, 43 Node ed e2e diary-conflicts-browser di nuovo superati.

## Limiti e prossimi passi

Worker e UI devono aggiornarsi insieme: il Worker storico ignora expectRevision. La prova con tale Worker certifica solo il percorso preesistente 2→3 capsule, non la protezione dai conflitti. I test usano SQLite e dati sintetici, l'iPhone è simulato solo come payload. Il nuovo ranking Finanza non cambia le notifiche personali.

Il ramo separato `dot/native-delete-ack-1222` a `3d70f00` prepara gestione del rifiuto di cancellazione iPhone; non è incluso nel candidato web, richiede revisione e Xcode. Il lavoro delta diario su `dot/diary-delta-1222` è parimenti separato. Non sovrapporre revisioni HealthKit e revisione server. Nessun collegamento dimostrato allo scarto Mg/K dell'utente; Safari, simulatore/iPhone, permessi HealthKit, D1 e rilascio restano gate.

### Ripresa nel checkout Codex

Quando Codex torna operativo, leggere AGENTS.md e STATUS. Prima controllare `git status -sb`, `git rev-parse HEAD`, `git log --oneline -5` e confrontare `git log --oneline --left-right HEAD...dot/lifeos-integrated-1222`. Se HEAD è ANCORA la base e il checkout è pulito, il ramo candidato può essere integrato localmente via fast-forward (`git merge --ff-only dot/lifeos-integrated-1222`), solo dopo coordinamento; altrimenti non forzare, preservare le modifiche concorrenti e integrare selettivamente in worktree. Ricontrollare test e documenti sullo SHA effettivo. Non usare reset, force push, deploy o workflow senza autorizzazione esplicita. Non avviare Codex mentre è fermo solo per questo passaggio.
