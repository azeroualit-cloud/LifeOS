# LifeOS

> **Stato verificato 25/12/2026, 14:43 (Italia):** il sito React/TypeScript e il servizio iPhone condividono il backend canonico su D1, in produzione dal cutover del 25/12. Web `ad22837` al 100%, servizio iPhone `2a4b1cf` invariato al 100%, stesso backend canonico e D1. 249/249 backend, 275/275 browser; allineamento condiviso, filtri e periodi corretti, righe Movimenti compatte e validazione Nutrizione associata ai campi. Griglie Avvisi/Piani condivise; verifica responsive su 14 sezioni, collaudo visivo personale e fisico ancora aperti. [IPA 114 non firmata](https://github.com/azeroualit-cloud/LifeOS/releases/download/build-114/LifeOS-114.ipa), 480 test Xcode superati per IPA 114; collaudo fisico da completare. Checkpoint nativo 15:25: 154/154 test mirati superati sullo stesso sorgente in piu esecuzioni (un timeout iniziale del benchmark, poi superato isolatamente), integrato localmente; nessuna nuova IPA. Checkpoint 18:27: correzione diario/totali iPhone integrata e 7/7 test Xcode mirati superati; collaudo fisico da completare. Per orientarsi: [mappa dei sorgenti web](web-next/README.md), [architettura](docs/ARCHITECTURE-REWORK.md), [roadmap grafica top-down](docs/REWORK-1225-DESIGN-GATES.md), [checkpoint](docs/REWORK-1225-STATE-AUDIT.md), [backlog dei riferimenti](docs/REWORK-1225-UX-BACKLOG.md). Tutte le sezioni successive sono cronologia, non la versione attuale.

**17/12/2026, [LifeOS 110 non firmata](https://github.com/azeroualit-cloud/LifeOS/releases/download/build-110/LifeOS-110.ipa)**. Download verificato. Ramo codex/lifeos-109-integration. [Stato](docs/STATUS.md) e [immagini della Dashboard](docs/previews/dashboard-110/README.md). Prova iPhone pendente.

## Cronologia

**16/12/2026, [LifeOS 109 non firmata](https://github.com/azeroualit-cloud/LifeOS/releases/download/build-109/LifeOS-109.ipa)**. Download verificato. Ramo codex/lifeos-109-integration. Prova iPhone pendente. [Stato](docs/STATUS.md).

**16/12/2026, codex/lifeos-109-integration:** sito e quote della spesa segnalata corretti; audit esteso e 13 test locali passati, nessuna nuova IPA. Checkpoint 18:27: correzione diario/totali iPhone integrata e 7/7 test Xcode mirati superati; collaudo fisico da completare. [Prove e limiti](docs/EXPENSE-SPLIT-109.md).

**16/12/2026, codex/lifeos-109-integration:** correzione rate spesa verificata localmente; sito e dati ancora da aggiornare dopo conferma. [Diagnosi e limiti](docs/EXPENSE-SPLIT-109.md). Nessuna IPA nuova.

**Stato corrente 16/12/2026:** candidata 109 sul ramo `codex/lifeos-109-integration`; recupero mirato del test tendenza peso, nessuna nuova IPA. Checkpoint 18:27: correzione diario/totali iPhone integrata e 7/7 test Xcode mirati superati; collaudo fisico da completare. [Stato](docs/STATUS.md) e [passaggio IA](docs/AI-HANDOFF.md). Le note successive sono cronologia.

**TDEE aggiornato e verificato — 12 novembre 2026.** [Run 43257504280](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43257504280), sorgente `b513c95`: compilazione, **23 unitari e 2 UI passati**, zero fallimenti/saltati. Verificate due sole pesate a un giorno di distanza, storico corto, ancoraggio a ultima pesata vecchia, esclusione dati oltre la finestra/futuri, copertura calorie e resistenza a una singola pesata anomala. Catture Salute e scenario ispezionate. Finestra: 14 giorni prima dell’ultima pesata, inclusa anche se oggi; nessun minimo arbitrario di numero/durata/confronti. Due date distinte necessarie per misurare variazione; copertura calorie 90% conservata. Modifica nel codice, **non nell’IPA 89 installata**; nuova IPA non richiesta. Nessun deploy.


**IPA 0.10.27 build 89 pubblicata e verificata — 12 novembre 2026.** [Scarica IPA](https://github.com/azeroualit-cloud/LifeOS/releases/download/ios-0.10.27-build89/LifeOS-89.ipa) · [Produzione riuscita](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43252634146). Sorgente `62533a1afb3295d70aad305339eacfd5d0554ec1`. Scaricato il file pubblico e verificati checksum `3932dda37cc8d65a0dfb4d21a084ae6a626861487f41a25e870b86fca52a4974`, versione/build di app e widget iPhone arm64, compatibilità import di avvio e presenza di 2.893 alimenti Coop e sette integratori con marca. Riutilizzate le 405 prove aggregate e i quattro avvii Release sul medesimo prodotto; nessun test ripetuto. Nessun deploy backend. IPA da firmare con Signulous; installazione conservando dati, prove fisiche e accettazione restano aperte. Le note sottostanti sono cronologia.


**Produzione IPA avviata — 12 novembre 2026:** [run 43252634146](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43252634146), sorgente `62533a1`, versione 0.10.27 build 89. Richiesta IPA-DELIVERY-2026-11-12. Controllo identità candidato e prove concluse, archivio iPhone, verifica pacchetto e pubblicazione; nessun test ripetuto, nessun deploy backend. Pubblicazione ancora da verificare.


**Candidato finale verificato senza IPA — 12 novembre 2026.** Prodotto `8ac2d4f`; sorgente dei test corretti `f901529`. Il run 43232065358 ha completato 405 test: 403 passati e due errori UI. Il [recupero mirato 43249620310](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43249620310) ha superato entrambi i casi, senza ripetere i 403 test passati né i quattro avvii Release già verdi. Copertura aggregata: **405/405 casi verificati**, non una nuova suite monolitica. Modificati soltanto test e selezione CI; codice/risorse/configurazione dell’app invariati. Catture finali ispezionate. **Nessuna IPA e nessun deploy backend.** Restano revisione utente, prove fisiche, parità dei dati personali e accettazione. Dettagli: [FINAL-CANDIDATE-2026-11-12.md](docs/FINAL-CANDIDATE-2026-11-12.md). Le note sottostanti sono cronologia.


**Verifica mirata avviata:** [43249620310](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43249620310), sorgente test `f901529`, solo macro decimali e annullamento File Bloom. Prodotto invariato rispetto a `8ac2d4f`; 403 test già passati e quattro avvii Release non ripetuti. Video originale: File cambia cartella e posizione del controllo Annulla mentre XCTest lo risolve. Attesa della Libreria interattiva da verificare, non ancora dimostrata.


## Stato corrente — 12 novembre 2026

Candidato su **codex/revision77** con **2.893 alimenti Coop, inclusi 208 Spesotti**, sette integratori con marca, unità capsule/compresse/grammi, modifica personale, cronologia per giorno e palette Liquid Glass compatta. [Gate finale senza IPA](https://github.com/azeroualit-cloud/LifeOS/actions/runs/43232065358) sul sorgente `8ac2d4f`, dopo verifiche mirate e catture ispezionate. [Report corrente](https://github.com/azeroualit-cloud/LifeOS/blob/codex/revision77/docs/AI-HANDOFF.md) · [copertura catalogo](https://github.com/azeroualit-cloud/LifeOS/blob/codex/revision77/docs/COOP-CATALOG-COVERAGE.json). **Nessuna IPA né deploy backend autorizzati nella nuova chat.** Prove fisiche e accettazione restano aperte. Le note successive sono cronologia.

**LifeOS 0.10.19 build 80 consegnata.** [IPA](https://github.com/azeroualit-cloud/LifeOS/releases/download/ios-0.10.19-build80/LifeOS-80.ipa), SHA-256 80a4e4759c810e2f2f69ef860a128d8cd020cf133cfa2e223cc4d51edf9f60c0. Sorgente 5aba0d5b888471025a45568d6ff567199b5a4fec. [Suite 368/368](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42224387516), [avvii Release 4/4](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42224387516), [confezionamento verificato](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42235788082). Restano firma Signulous, aggiornamento sul telefono, parità dei dati personali, verifiche fisiche e accettazione esplicita.

**LifeOS 0.10.18 build 79 consegnata.** [IPA](https://github.com/azeroualit-cloud/LifeOS/releases/download/ios-0.10.18-build79/LifeOS-79.ipa), SHA-256 f7a9155e27fc27fd30a39e8422a43bfa26bdfdae69f0920ed87cf4c1d22a6f15. Sorgente 2d33d8aba9dad6d996cbaff81b99a1212a53ba20. [Suite 368/368](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42124676946), [avvii Release 4/4](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42189948045), [confezionamento verificato](https://github.com/azeroualit-cloud/LifeOS/actions/runs/42194114583). Restano firma Signulous, aggiornamento sul telefono, parità dei dati personali, verifiche fisiche e accettazione esplicita.

**Start here / Inizia da qui:** [report corrente per qualsiasi IA](docs/AI-HANDOFF.md).

Applicazione iPhone nativa per attività, turni, finanza, salute e raccolta di contenuti Bloom, con web/backend Cloudflare separati.

## Stato attuale — 4 novembre 2026

Ultima IPA distribuita: **0.10.17 / build 78**. Test tecnici superati sul simulatore, ma **l’utente ha rifiutato la build come pronta per la produzione**. Restano difetti UI/UX da correggere. Nessuna nuova IPA prodotta dall’aggiornamento dei documenti.

- [Piano operativo approvato e gate](docs/PROJECT-RELEASE-PLAN.md) · [copertura requisiti](docs/REQUIREMENT-COVERAGE.json) · [manifesto](docs/EXECUTION-MANIFEST.json).
- [Checklist unificata](docs/PROJECT-CHECKLIST.md) · [Brief Salute bodybuilding per Astra → Terra](docs/HEALTH-BODYBUILDING-BRIEF.md).
- [Stato corrente e limiti](docs/STATUS.md) · [stato build strutturato](docs/BUILD-STATE.json).
- [Istruzioni di lavoro](AGENTS.md) · [decisioni utente e conferme sui conflitti](docs/USER-DECISIONS.md).
- [Correzioni e difetti aperti](docs/OPEN-ISSUES.md) · [inventario storico delle 238 voci](docs/decision-history/2026-11-04-inventory.md).
- [Flussi e tecnologie](docs/ARCHITECTURE-CURRENT.md) · [prove della build 78](docs/native/REVISIONE-78.md).

## Dove lavorare

`native-next/` è la sorgente canonica corrente dell’app. Il workflow la applica a una base fissata e verificata: non sviluppare soltanto sul vecchio ZIP. `web/` e `backend/` sono componenti distinti; non assumere che `web/worker.mjs` sia identico al Worker live senza un confronto.

Ramo predefinito: `main`. Ramo di lavoro corrente: `codex/revision77`; il nome storico del ramo non indica la versione della build. Leggere sempre HEAD e stato corrente prima di partire. Le istruzioni META-01 richiedono conferma prima di sostituire una regola attiva in conflitto; META-02 richiede aggiornamento del repository e dei report ai checkpoint.

Lo [storico precedente del README](README-HISTORY-2026-11-04.md) è conservato come documento storico, non come stato corrente.
