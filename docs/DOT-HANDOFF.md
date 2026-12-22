# Handoff Dot → Codex · LifeOS · 22 dicembre 2026

**Solo locale. Nessun push, deploy, workflow remoto o IPA.**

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
