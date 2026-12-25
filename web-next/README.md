# LifeOS web-next: map of source and local verification

The new web source is React + strict TypeScript + Vite. Its build does **not** import `web/app.html`. The canonical React webapp has been deployed since 25 December; on this development branch, distinguish the exact released commit from local candidates. See the latest state audit rather than inferring a release from HEAD.

## Where to change things

- `src/App.tsx`: routes and legacy hash aliases; layout and navigation.
- `src/ui/`: common controls, spacing/colour tokens, per-digit odometer, charts.
- `src/core/`: transport and typed response validation helpers, command journal/retry, day/money formatting.
- `src/features/<domain>/`: page layout and interaction, not financial/nutrition policy.
- `../backend/http/dispatcher.mjs`: 50 explicit API paths. The local Workerd stage authenticates and verifies an isolated synthetic D1 before dispatch; the production adapter is `../backend/production/worker.mjs`, as deployed on the two origins. It verifies origin, dataset and rate limits before dispatch. Private production bindings and backups remain outside source; all local test commands use isolated synthetic data.
- `../backend/bloom-foods/legacy/`: bounded compatibility modules (schema, shared helpers, foods, Bloom, diary, settings, personal, health). Production-era build uses the explicit offline assembly in `scripts/deploy-bloom-foods-93.py`; the stage uses explicit domain imports, never the compatibility facade.
- `../backend/<domain>/domain`: pure rules and calculations; `application`: use cases; `infrastructure`: D1 boundaries/migrations; `http`: DTO/controller.
- `finance-catalog`, `finance-ledger`, `finance-budget`, `finance-plans`, `finance-overview`: stable category IDs and cents, ledger/receipts, budget, plans and balances respectively.
- `nutrition`: native-compatible portion and nutrient calculations, shared goal settings, catalog CAS/receipts, diary edits, HealthKit mirror distinction; `bloom`: notes and collections; `activities`, `personal-events`, `habits`, `dashboard`, `health`, `alerts`: corresponding domains. The local stage includes explicitly reviewed legacy RPCs; exact simulator/API verification is distinct from physical iPhone and HealthKit checks.

## Run (synthetic only)

- `npm ci --prefix web-next`, `npm ci --prefix backend/finance-catalog`.
- `npm run build --prefix web-next` (strict TS + Vite).
- `npm test --prefix backend/finance-catalog` (Node and isolated Workerd D1).
- `node --test --test-concurrency=1 web-next/tests/*browser.test.mjs` (Chrome installed locally).
- `python -X utf8 scripts/build-worker-68.py`, `node --test backend/activities/tests/*.test.mjs` (generated offline legacy activity integration).
- `node --test web/tests/alert-draft.test.mjs` (same shared evaluator).

Read `../docs/REWORK-1225-STATE-AUDIT.md` for the latest checkpoint and `../docs/REWORK-1224.md` for prior evidence. The canonical backend suite is the package test under `backend/finance-catalog`; recursively collecting historical test files also invokes retired artifacts and outdated contracts, which are separately audited rather than silently skipped. No networked DB is contacted by these commands. Do not deploy until the coordinated release gates in `../docs/REWORK-CUTOVER.md` pass. Nas selected private local rehearsal and direct production once compatibility is verified, not a public stage.

## Gate code-only rollback (local, explicit; intentionally red until resolved)
- `node backend/finance-catalog/local/rehearse-rollback.mjs` requires the separately saved, pinned prior Worker source artifacts. It never uses credentials or production DB. The old picker and blind legacy writer demonstrate why code-only rollback to the old gateway is unsafe; canonical normal/normal cross-client verification now passes locally. The installed client still needs exact Xcode and physical verification. See the latest rework checkpoint. This is separate from the green unit/browser suite because it detects a real incompatibility, not a feature regression.

- `node backend/finance-catalog/tests/audit-legacy-web.mjs`: inventory of direct RPC literals in the hash-pinned prior deployed website; lower-bound only, not a feature or payload parity check.

- `powershell -File scripts/check-rework-bundle.ps1` (Wrangler dry-run + smoke on the exact locally bundled Worker; placeholder D1 ID, synthetic service bindings only, no upload). Run after the strict build.
- `node web-next/tests/quality-lab.mjs`: 3 cold runs for each of Dashboard, Nutrizione, Finanza with controlled mobile throttling. Local LCP/CLS and EventTiming samples, not field Core Web Vitals.
- `node backend/finance-catalog/tests/benchmark-10k.mjs`: warm 10k synthetic movement benchmark.
- `../docs/REWORK-1224-RELEASE-GATE.md`: explicit release gates, emergency read-only and remaining iPhone checks.

- Optional actual WebKit browser gate (not native iPhone): set `PLAYWRIGHT_BROWSERS_PATH` to an isolated local cache, run `node web-next/node_modules/playwright/cli.js install webkit`, then `node --test web-next/tests/webkit-stage.test.mjs`. iPhone 15 Pro viewport emulation, 14 routes in both themes, supplement write/read and actual blur fallback. Physical Safari/HealthKit/Xcode still separate.
