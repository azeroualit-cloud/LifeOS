# LifeOS web-next: map of source and local verification

The new web source is React + strict TypeScript + Vite. Its build does **not** import `web/app.html`. It is still an isolated candidate, not an accepted production release.

## Where to change things

- `src/App.tsx`: routes and legacy hash aliases; layout and navigation.
- `src/ui/`: common controls, spacing/colour tokens, per-digit odometer, charts.
- `src/core/`: transport and typed response validation helpers, command journal/retry, day/money formatting.
- `src/features/<domain>/`: page layout and interaction, not financial/nutrition policy.
- `../backend/http/dispatcher.mjs`: 22 explicit API paths. A production adapter must authenticate and verify the database scope before dispatch.
- `../backend/<domain>/domain`: pure rules and calculations; `application`: use cases; `infrastructure`: D1 boundaries/migrations; `http`: DTO/controller.
- `finance-catalog`, `finance-ledger`, `finance-budget`, `finance-plans`, `finance-overview`: stable category IDs and cents, ledger/receipts, budget, plans and balances respectively.
- `nutrition`: native-compatible portion and nutrient calculations, diary edits, HealthKit mirror distinction; `bloom`: notes and collections; `activities`, `habits`, `dashboard`, `health`, `alerts`: corresponding domains. Legacy RPC compatibility still requires final gateway integration.

## Run (synthetic only)

- `npm ci --prefix web-next`, `npm ci --prefix backend/finance-catalog`.
- `npm run build --prefix web-next` (strict TS + Vite).
- `npm test --prefix backend/finance-catalog` (Node and isolated Workerd D1).
- `node --test web-next/tests/*browser.test.mjs` (Chrome installed locally).
- `python -X utf8 scripts/build-worker-68.py`, `node --test backend/activities/tests/*.test.mjs` (generated offline legacy activity integration).
- `node --test web/tests/alert-draft.test.mjs` (same shared evaluator).

Read `../docs/REWORK-1224.md` for checkpoint evidence and explicit parity gaps. No networked DB is contacted by these commands. Do not deploy from this branch until authenticated staging and release gates are satisfied.
