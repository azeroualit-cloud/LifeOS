# Frontend LifeOS in migrazione

Questo progetto e il primo slice reale, **non** un sostituto completo della webapp pubblicata. React + TypeScript strict + Vite; backend nel modulo `../backend/finance-catalog`.

## Avvio locale (solo dati sintetici)

Dalla radice del worktree:

```powershell
npm ci --prefix backend/finance-catalog
npm ci --prefix web-next
npm run build --prefix web-next
node backend/finance-catalog/local/start.mjs
```

Aprire http://127.0.0.1:8788. Il server serve gli asset compilati e il vero D1 locale workerd in memoria, non il D1 personale. Si azzera all'arresto. Nessuna configurazione di deploy. Catalogo CRUD, Movimenti (creazione ordinaria, classificazione, modifica/eliminazione standalone) e Analisi sono route lazy React; ricevute CAS, import D1 sintetico e journal retry. Piani, bollette, trasferimenti in modifica, regole prospettiche e altre route restano aperti. Il client legacy riceve una proiezione dal catalogo, ma l'IPA reale non e ancora collegata.

## Mappa

- `src/features/finance/catalog-types.ts`: DTO e validazione del confine.
- `catalog-api.ts`: trasporto, nessun accesso DB.
- `CatalogPage.tsx`: UI e stato del form, nessuna regola di dominio.
- `src/ui`: token e primitive condivise. Il layout corrente del solo catalogo e preliminare; parita visiva dell'intero prodotto non testata.
- `../backend/finance-catalog/domain`: regole pure; `application`: use cases; `infrastructure`: SQL e accesso D1; `http`: controller. `local/` non e un adapter di produzione.

## Verifica

```powershell
npm test --prefix backend/finance-catalog
npm run build --prefix web-next
node --test web-next/tests/catalog-browser.test.mjs
```

La regressione legacy richiede l'artefatto locale congelato con SHA256 documentato, non scarica il sito o dati reali. I 7 test browser usano Chrome installato, risposte HTTP, D1 workerd sintetico e il build vero. Non alterare aspettative per ottenere verde. Verifiche e gate: `../docs/REWORK-1224.md`.
