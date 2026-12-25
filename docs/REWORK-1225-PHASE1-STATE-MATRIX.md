# Phase 1 route/state evidence matrix (25 Dec 2026, 82770ed + isolated candidates)

Companion to `REWORK-1225-DESIGN-GATES.md` and prior chronological state audit.
Verification inventory, not a phase-complete or production claim. Exact source
and named existing test assertions reviewed; no duplicate full-suite run.
Updated after verified ordinary Calendar/Activity draft correction and isolated
offline/visual candidates. No private records or new runtime testing in this doc update.

**Legend:** T = current source with specific existing test evidence (the named
scenario, not exhaustive); P = behavior exists but incomplete/test scope narrow;
U = ordinary scenario unverified; X = independently reproduced gap; — = not
applicable. Skeleton `C` is contextual/deferred, not zero-content placeholder
requirement. Every data route has a real loading/status and error path in source,
but neither presence of a role nor a passing route-navigation smoke proves
all failure/empty/disabled or offline variants. `L` in Offline = tested **lost
confirmation/uncertain write**, not demonstrated real airplane-mode recovery.
I = isolated candidate evidence not yet in exact baseline 82770ed. `O(I)` =
real browser-offline before-send/recovery evidence on specified ordinary forms
only (2bfdbe8). Cold offline reload, other route/operation offline saves, and
actual after-send network-loss scenarios on other routes remain unverified;
generic network failure/timeout is not a distinct offline label on every route.

| Route | Empty / unknown | Loading | Skeleton | Error | Success | Disabled | Offline | Conflict |
|---|---|---|---|---|---|---|---|---|
| Dashboard | T absent nutrition, daily agenda | P status | C prototype isolated | T missing nutrition not zero; P whole-read | T confirmed habit | P pending blocks habit | U | P receipt/stale guard, no targeted ordinary habit conflict |
| Calendario | T personal vs unavailable; day/month | T partial personal, primary and held retry | C | T ordinary event retained on 503; primary/personal retry T | T event/shift/series and recovery | T reversed time, day selection guard, missing fresh category | U | T removed category requires explicit reselect; P series/other draft conflicts |
| Attività | T no categories/tasks/orphans | P primary; T routine | C | T empty/read failure, routine and ordinary task draft recovery | T CRUD, drag/drop, routine and draft replay-free recovery | T bulk confirmation, routine pending, transient form block | L routine | T routine stale/discard; P ordinary edit conflict |
| Nutrizione | T no observation vs zero/partial, 30 micros | T held retry, selected-day race | C | T manual/portion retained on 503, pin fallback, stats retry | T create/edit/delete/stack/pins | T manual/portion bounds and pending; I fresh offline guard | L stack exact journal; O(I) manual/portion fresh-before-send, manual read recovery | T stack and pin stale, ordinary specific cases |
| Finanza overview | T null vs complete net worth, historical missing | T held/timed-out primary, planning | C | T timeout/retry and planning draft | T planning configuration | T timeout releases refresh; unknown enabled bonus refused | U | T planning stale draft |
| Movimenti | T filter no hits, full-month search | P primary; scoped retry | C | T ordinary 503 keeps draft and blocks save | T create/edit/bulk/transfer | T validation and pending; I fresh offline guard | L lost create receipt after tab close; O(I) create fresh-before-send/read recovery | T stale quote/suggestion, command recovery |
| Analisi | T no reference/no observation/known trend | T held actual primary and preference | C | T 503/retry preserves category | T read result only; layout write T | P refresh/category selection | U | P CAS layout; no domain mutation |
| Budget | T salary unknown/incomplete and no plans | T estimate panel and primary status P | C | T 503/layout recovery | T estimate and month history | T required visibility/pending | L estimate receipt | T stale estimate and draft |
| Piani | P empty plan text; actual populated coverage stronger | P status | C | T saved layout read failure/recovery; U ordinary active form failure (priority below) | T atomic payment/resume | T inactive/pending/delete recovery | L existing pending payment resume (not proven offline) | P revision checks; U changed-category/revision during draft |
| Categorie | P archived/groups and historical unmatched; zero groups/empty category contextual text absent | P primary status, T usage | C | T usage retry; P prior catalog status | T CRUD/stable labels | T scoped pending + layout controls | U | P revision/CAS contract; ordinary draft case not exhaustive |
| Salute | T null vs zero/partial, independent TDEE | T TDEE, P primary status | C | T 503/read/TDEE draft | T TDEE criteria; read result | T TDEE invalid/unavailable controls | U | T TDEE criteria stale draft |
| Bloom | P empty filtered vs read states present; long draft tests | P list/detail status | C | T list transient draft recovery; U detail active-draft failure | T note/category/import | T navigation confirmation, draft preservation | U on first offline; journal exists | P token/write guards, ordinary stale note behavior not exhaustive |
| Avvisi | P no reference/signal/registry/log explicit; no-signal eligibility ambiguous | P primary + settings status | C | T layout/read-only feedback, P unsaved rule during primary transient | T saved simulation/settings, no dispatch | T invalid threshold, unavailable period | L layout uncertainty retry (not proven offline) | P version token/stale indication, ordinary rule conflict test not exhaustive |
| Guida | — static | — data, lazy module shell P | — | — data; shared lazy boundary T | T navigation | — data actions | U static cache offline | — |

## Evidence index (existing named tests; suffix `-browser.test.mjs` unless noted)

- Dashboard: `dashboard`, `dashboard-approved-daily`, `dashboard-date-context`;
  historical/no-zero and confirmation observed. Prototype skeleton measured CLS
  zero before and after, not established performance win; not part of this source.
- Calendar/Activities: `calendar-personal-state`, `calendar-selected-day-preview`,
  `activities-empty`, `activities`, `activity-task`, `activity-bulk-delete`,
  `event-series`, `routine-config`, `read-feedback-command`, `activity-draft-refresh`
  (now current 82770ed).
- Nutrition: `nutrition-draft-refresh`, `nutrition-period-absence`, `nutrition`,
  `nutrition-pins`, `stack-layout-recovery`, `supplement-stacks`,
  `diary-portion-validation`, `manual-diary-validation`, `nutrition-approved-separate`.
  Isolated offline: `ordinary-offline-fresh-save`, `ordinary-offline-read-recovery`
  (2bfdbe8, not part of baseline).
- Overview/Analysis: `overview`, `overview-cls`, `query-deadline`, `financial-history`,
  `observation-states`, `period-summary`, `read-feedback`, `webkit-stage` (controlled
  Analysis readiness). Analysis eligibility remains ambiguous where DTO lacks count;
  no false all-clear and no duplicated client threshold computation.
- Movimenti: `movements-access` only ordinary transient/error/command assertions
  counted here; `movement-filters`, `movement-create-validation`,
  `movement-edit-validation`, `durable-create`, `transfer-edit`, `routing`,
  `suggestion`, `movements-web-layout`. Isolated offline tests above also cover
  ordinary create and read recovery.
- Budget/Piani: `budget-settings`, `budget-web-layout`, `read-feedback-command`,
  `catalog`, `plan-resume`, `plans`, `plans-web-layout`, `legacy-extra-status`.
- Categorie: `catalog`, `catalog-web-layout`, `category-usage`,
  `read-feedback-readonly`, `catalog-access` ordinary read/error assertions.
- Health: `observation-states`, `tdee`, `read-feedback`.
- Bloom: `bloom`, `bloom-scope` ordinary list transient assertion only,
  `bloom-tools`, `bloom-collection-delete`, `web-imports`.
- Alerts: `alert-settings`, `alert-threshold-validation`, `alert-custom-drafts`,
  `alerts-web-layout`, `remaining-routes` (simulation no write).
- Shared lazy error recovery: `route-recovery` verified real chunk failure keeps
  shell and explicit reload. Shared bounded read/type/race tests: `query-deadline`.
  Shared configurations: `web-layout`, `web-layout-extended`, plus per-route
  tests. These do not imply every nested action has separately exercised states.

## What changed since the previous state inventory

- **Calendar/Activities current candidate** (`0452baa` integrated `82770ed`):
  previous independent same-month 503 red (ordinary recurring-event form loses
  title, notes, times, location, recurrence, end date) now green. Ordinary task
  form independently reproduced and corrected too. Both retain exact disabled
  draft through actual held retry; no stale agenda, zero POST/DB change before
  verification and one applied receipt each. Fresh removed category is blocked
  until explicit valid selection. 18 distinct scoped browser tests green; strict
  build green. Selected day B/monthly, shift, recurrent series, category/routine
  and period guards preserved. Other editor and pending paths not changed.
  See `ACTIVITY-DRAFT-REFRESH-1225.md`. This resolves that red, not all Calendar
  state combinations or offline behavior.
- **Isolated actual offline pilot** (`2bfdbe8`, see its
  `REWORK-1225-OFFLINE-DRAFT.md`): `context.setOffline(true)`, actual
  `navigator.onLine=false` and Chromium disconnected network error, no mocked
  response. Baseline allowed fresh manual/portion/Movement create starts while
  already offline; portions and Movements could enter ambiguous pending state
  even though no server write/receipt. New guard red0/3 -> green3/3 prevents a
  new attempt/journal, leaves otherwise permitted fields editable and explicit
  status. Reconnect alone does not read or write; explicit fresh valid save
  applies once. Two independent ordinary read-recovery tests (Nutrition manual,
  Movimenti) show real offline refresh failure keeps unsaved fields and blocks
  writes until explicit successful reread, then one save/row. Combined 10/10 scoped
  executions incl existing validations. Only these cases were exercised. An
  interrupted request *after* submission still uses conservative existing exact
  receipt recovery, not a new proof of offline save after network interruption.
  No cold offline reload/data cache, no arbitrary offline storage/auto replay,
  no proof of other routes, no offline edit/delete/pay or other save workflow
  coverage, and online signal alone is not proof of connectivity. Not integrated
  into 82770ed; root exact combined gate still required.
- **Ordinary rendered field audit** (visual agent reported): 347 fields across
  24 ordinary rendered states; no additional measurable discrepancies detected.
  This is visual/geometry inventory, not 347 domain state executions, full
  manual contrast/a11y, offline or conflict proof. CSS architecture guard
  `f30b342` separate isolated verification: byte-identical built CSS, 17/17
  regressions; no aesthetic approval implied.
- **Release carousel** isolated `fcec16d`: existing 44x44 native target present,
  but five glyphs were 0x0. Red active marker 0x0 expected12x12; corrected existing
  declared glyph geometry, no target size, palette or logic change. Green40
  measured cases (5 slides x 4 widths x2 themes), active12/inactive8 centered,
  keyboard/Escape, existing once-only acknowledgment preserved; 3/3 browser
  tests. See commit's `REWORK-1225-RELEASE-INDICATORS.md`. This verifies a visible
  control state, not generally all modals or screen loading.
- Existing FinancialHistory read-feedback ownership (`b4b54f5`) and alignment
  corrections `c760de8`, `b6391b4`, `1bf7818` are in baseline. They improve
  reuse/containment with preserved state assertions, not a general new state
  contract. Source map `DESIGN-SYSTEM.md` distinguishes requirements, best
  practice and taste.

## Next highest ordinary state gap (source-level candidate, not confirmed)

Piani: native/web finance continuity is high-value and a payment/plan form
contains consequential values. On exact 82770ed, `PlansPage` still mounts
`PlanEditor` only under `editor && data`. The editor holds its draft locally,
while the shared reader clears data on a failed response. Earlier tests show
saved layout/recovery and atomic receipt behavior, not retention of an active
ordinary unsaved plan form across same-month primary read failure. Also,
`PlanEditor` computes `chosen` as the first available category if the selected
ID becomes unavailable, and `PlansPage.save` takes expected revisions from the
latest data rather than the original editor context. Do not assume that this
has already lost or misclassified a real movement: source evidence only,
independent ordinary synthetic proof required before any correction.

Prioritize one narrow ordinary plan creation red/green case: same-month 503
while amount/name/category/interval draft is open, explicit retry, then change
selected category availability from a separate synthetic ordinary action and
prove no silent fallback or write before confirmed explicit choice/review.
Compare baseline request + persisted category, no production data, no
simulated access/denial or other private workflows. If needed, separately prove
old revision conflict on ordinary edit; don't retain stale plan fund/payment
quotes or overwrite current revisions just to retain a draft. Hold any
implementation until evidence/review. This is preferable to proliferating
skeleton cosmetics or blanket cache changes.

## Honest exit status

14/14 route/state inventory now updated; confirmed previous ordinary draft red
resolved in current candidate and three ordinary offline fresh-before-send
cases isolated green. Phase 1 acceptance is **not complete**: isolated work
needs exact integrated verification, Piani ordinary draft/category conflict
unverified, real offline coverage only the specified open forms, other
before/after send/cold cases unverified, loading geometry and stale-read
states partial. Skeleton is contextual and its isolated Dashboard prototype
showed no CLS improvement; no blanket change required. Visual field audit and
carousel result are useful adjacent evidence, not proof of all eight state
contracts. No percentage, no claim of production deployment from this report.
