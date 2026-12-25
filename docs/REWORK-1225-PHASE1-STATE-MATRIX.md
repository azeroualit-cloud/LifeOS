# Phase 1 route/state evidence matrix (25 Dec 2026, a33d365; exact combined gate pending)

Companion to `REWORK-1225-DESIGN-GATES.md` and prior chronological state audit.
Final scoped inventory. Piani and the earlier ordinary offline pilot are live;
three newest corrections are integrated in a33d365 but exact combined gate and
release remain pending. No new runtime tests or private records in this update.

**Legend:** T = current source with specific existing test evidence (the named
scenario, not exhaustive); P = behavior exists but incomplete/test scope narrow;
U = ordinary scenario unverified; X = independently reproduced gap; — = not
applicable. Skeleton `C` is contextual/deferred, not zero-content placeholder
requirement. Every data route has a real loading/status and error path in source,
but neither presence of a role nor a passing route-navigation smoke proves
all failure/empty/disabled or offline variants. `L` in Offline = tested **lost
confirmation/uncertain write**, not demonstrated real airplane-mode recovery.
G = integrated candidate, independently verified in scoped tests, exact combined
gate pending. `O` =
real browser-offline before-send/recovery evidence on specified ordinary forms
only (2bfdbe8). Cold offline reload, other route/operation offline saves, and
actual after-send network-loss scenarios on other routes remain unverified;
generic network failure/timeout is not a distinct offline label on every route.

| Route | Empty / unknown | Loading | Skeleton | Error | Success | Disabled | Offline | Conflict |
|---|---|---|---|---|---|---|---|---|
| Dashboard | T absent nutrition, daily agenda | P status | C prototype isolated | T missing nutrition not zero; P whole-read | T confirmed habit | P pending blocks habit | U | P receipt/stale guard, no targeted ordinary habit conflict |
| Calendario | T personal vs unavailable; day/month | T partial personal, primary and held retry | C | T ordinary event retained on 503; G existing ordinary series draft/split intent; primary/personal retry T | T event/shift/series and recovery | T reversed time, day selection guard, missing fresh category | U | T removed category requires explicit reselect; G original series token guard; P other draft conflicts |
| Attività | T no categories/tasks/orphans | P primary; T routine | C | T empty/read failure, routine and ordinary task draft recovery | T CRUD, drag/drop, routine and draft replay-free recovery | T bulk confirmation, routine pending, transient form block | L routine | T routine stale/discard; P ordinary edit conflict |
| Nutrizione | T no observation vs zero/partial, 30 micros | T held retry, selected-day race | C | T manual/portion retained on 503, pin fallback, stats retry; G FoodCatalog draft | T create/edit/delete/stack/pins | T manual/portion bounds and pending; T fresh offline guard | L stack exact journal; O manual/portion fresh-before-send, manual read recovery | T stack and pin stale, ordinary specific cases |
| Finanza overview | T null vs complete net worth, historical missing | T held/timed-out primary, planning | C | T timeout/retry and planning draft | T planning configuration | T timeout releases refresh; unknown enabled bonus refused | U | T planning stale draft |
| Movimenti | T filter no hits, full-month search | P primary; scoped retry | C | T ordinary 503 keeps draft and blocks save | T create/edit/bulk/transfer | T validation and pending; T fresh offline guard | L lost create receipt after tab close; O create fresh-before-send/read recovery | T stale quote/suggestion, command recovery |
| Analisi | T no reference/no observation/known trend | T held actual primary and preference | C | T 503/retry preserves category | T read result only; layout write T | P refresh/category selection | U | P CAS layout; no domain mutation |
| Budget | T salary unknown/incomplete and no plans | T estimate panel and primary status P | C | T 503/layout recovery | T estimate and month history | T required visibility/pending | L estimate receipt | T stale estimate and draft |
| Piani | P empty plan text; actual populated coverage stronger | T held create retry | C | T saved layout recovery and ordinary create draft retention | T atomic payment/resume | T inactive/pending/delete recovery | L existing pending payment resume (not proven offline) | T explicit category review and stale opening plan revision block; P non-create transient draft coverage |
| Categorie | P archived/groups and historical unmatched; zero groups/empty category contextual text absent | P primary status, T usage | C | T usage retry; P prior catalog status | T CRUD/stable labels | T scoped pending + layout controls | U | P revision/CAS contract; ordinary draft case not exhaustive |
| Salute | T null vs zero/partial, independent TDEE | T TDEE, P primary status | C | T 503/read/TDEE draft | T TDEE criteria; read result | T TDEE invalid/unavailable controls | U | T TDEE criteria stale draft |
| Bloom | P empty filtered vs read states present; long draft tests | P list/detail status | C | T list transient draft recovery; U detail active-draft failure | T note/category/import | T navigation confirmation, draft preservation | U on first offline; journal exists | P token/write guards, ordinary stale note behavior not exhaustive |
| Avvisi | P no reference/signal/registry/log explicit; no-signal eligibility ambiguous | P primary + settings status | C | T layout/read-only feedback, G unsaved rule during primary transient/month transition | T saved simulation/settings, no dispatch | T invalid threshold, unavailable period | L layout uncertainty retry; G global rule exact receipt recovery (not proven offline) | P version token/stale indication, ordinary rule conflict test not exhaustive |
| Guida | — static | — data, lazy module shell P | — | — data; shared lazy boundary T | T navigation | — data actions | U static cache offline | — |

## Evidence index (existing named tests; suffix `-browser.test.mjs` unless noted)

- Dashboard: `dashboard`, `dashboard-approved-daily`, `dashboard-date-context`;
  historical/no-zero and confirmation observed. Prototype skeleton measured CLS
  zero before and after, not established performance win; not part of this source.
- Calendar/Activities: `calendar-personal-state`, `calendar-selected-day-preview`,
  `activities-empty`, `activities`, `activity-task`, `activity-bulk-delete`,
  `event-series`, `routine-config`, `read-feedback-command`, `activity-draft-refresh`
  (live); new series draft case G, documented in `REWORK-1225-SERIES-DRAFT.md`.
- Nutrition: `nutrition-draft-refresh`, `nutrition-period-absence`, `nutrition`,
  `nutrition-pins`, `stack-layout-recovery`, `supplement-stacks`,
  `diary-portion-validation`, `manual-diary-validation`, `nutrition-approved-separate`.
  Ordinary offline: `ordinary-offline-fresh-save`, `ordinary-offline-read-recovery`
  (2bfdbe8, now live); FoodCatalog G in `REWORK-1225-FOOD-DRAFT.md`.
- Overview/Analysis: `overview`, `overview-cls`, `query-deadline`, `financial-history`,
  `observation-states`, `period-summary`, `read-feedback`, `webkit-stage` (controlled
  Analysis readiness). Analysis eligibility remains ambiguous where DTO lacks count;
  no false all-clear and no duplicated client threshold computation.
- Movimenti: `movements-access` only ordinary transient/error/command assertions
  counted here; `movement-filters`, `movement-create-validation`,
  `movement-edit-validation`, `durable-create`, `transfer-edit`, `routing`,
  `suggestion`, `movements-web-layout`. Ordinary offline tests above also cover
  ordinary create and read recovery.
- Budget/Piani: `budget-settings`, `budget-web-layout`, `read-feedback-command`,
  `catalog`, `plan-resume`, `plans`, `plans-web-layout`, `legacy-extra-status`;
  actual Piani three-case red/green in `PLANS-DRAFT-REFRESH-1225.md`.
- Categorie: `catalog`, `catalog-web-layout`, `category-usage`,
  `read-feedback-readonly`, `catalog-access` ordinary read/error assertions.
- Health: `observation-states`, `tdee`, `read-feedback`.
- Bloom: `bloom`, `bloom-scope` ordinary list transient assertion only,
  `bloom-tools`, `bloom-collection-delete`, `web-imports`.
- Alerts: `alert-settings`, `alert-threshold-validation`, `alert-custom-drafts`,
  `alerts-web-layout`, `remaining-routes` (simulation no write); G disabled rule
  recovery in `ALERTS-RULE-DRAFT-RECOVERY-1225.md`.
- Shared lazy error recovery: `route-recovery` verified real chunk failure keeps
  shell and explicit reload. Shared bounded read/type/race tests: `query-deadline`.
  Shared configurations: `web-layout`, `web-layout-extended`, plus per-route
  tests. These do not imply every nested action has separately exercised states.

## What changed since the previous state inventory

- **Calendar/Activities live correction** (`0452baa` integrated `82770ed`):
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
- **Actual offline pilot, now live** (`2bfdbe8`, see its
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
  coverage, and online signal alone is not proof of connectivity. Live a3ee2d6 with exact combined browser 211/211; retained in 3454a79.
- **Ordinary rendered field audit** (visual agent reported): 347 fields across
  24 ordinary rendered states; no additional measurable discrepancies detected.
  This is visual/geometry inventory, not 347 domain state executions, full
  manual contrast/a11y, offline or conflict proof. CSS architecture guard
  `f30b342` separate isolated verification: byte-identical built CSS, 17/17
  regressions; no aesthetic approval implied.
- **Release carousel** `fcec16d`, now live: existing 44x44 native target present,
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

## Closure evidence and release boundary

- **Piani (live 3454a79)**: 8663a31 / 3a39d63, independent 0/3 red to 3/3
  green, 19/19 scoped ordinary tests. Actual wrong-category write on baseline;
  now explicit category review, creation draft preserved through 503/retry,
  stale opening plan revision blocked. Exact live browser gate 214/214, backend
  243/243, bundle 6/6; previous unchanged guard 11/11. See
  `PLANS-DRAFT-REFRESH-1225.md` and `REWORK-1225-STATE-AUDIT.md`.
- **Avvisi (G)**: 3bbe854 -> 329eb3a, independent 0/2 red to 2/2 green, six
  scoped ordinary browser cases. Disabled global rule draft survives primary
  503/retry/month change; actual lost applied response retains exact manual retry
  across report transition, no auto replay, one unchanged document after retry,
  notification log unchanged. Stale report not shown. See
  `ALERTS-RULE-DRAFT-RECOVERY-1225.md`.
- **FoodCatalog (G)**: cb53e6d -> f889933, actual primary day 503 previously
  removed draft; 0/1 red to 1/1 green, five scoped ordinary browser and three
  canonical catalog D1 cases green. Exact eight fields retained, save blocked
  until explicit verified read, zero interim writes, one applied receipt.
  Known potassium zero preserved; stale diary not shown. See
  `REWORK-1225-FOOD-DRAFT.md`.
- **Existing ordinary Calendar series (G)**: d319dc0 -> a33d365, actual 503
  previously lost ten fields and reverted future-occurrence split to whole
  series. 0/1 red to 1/1 green, eight scoped browser and seven canonical D1/
  recurrence cases green. Exact split mode and fields retained, blocked during
  failed read, one explicitly applied split with original token, parent cutoff
  and previous occurrences verified. Historical clock-parity suite could not
  load its ignored manual artifact; not counted green. See
  `REWORK-1225-SERIES-DRAFT.md`.

## Phase 1 exit decision

14/14 route-state inventory complete; scoped known ordinary high-impact
regressions above independently corrected. The three G entries are integrated
locally only at a33d365. **Acceptance remains conditional** on the exact full
combined gate (build, canonical tests, browser suite and package/provenance checks)
without changing the assertions. Only release verification can mark them live.

This is scoped acceptance, not exhaustive state coverage: cold offline reload,
other operations while offline, after-send network interruptions beyond named
receipt cases, all nested draft/conflict combinations (including non-create plan
forms), manual physical-device accessibility and field performance remain outside
this evidence. Contextual empty-state copy and skeleton alternatives do not justify
another blanket rewrite; Dashboard skeleton prototype measured CLS 0 both ways.
Do not reopen Phase 1 merely to obtain a fictitious 100%: newly reproduced
ordinary consequential defects remain actionable, documented gaps remain distinct
from tested scenarios. Transition to Phase 2 only after the combined gate passes;
shared component ownership already audited in `REWORK-1225-COMPONENT-OWNERSHIP.md`.
No palette/motion decision or broad design approval follows from this handoff.

**Release verification, 10:48 Italy:** exact a33d365 completed canonical243/243 and browser222/222, no failure/skip, package6/6 and 37 exact assets, deployed web100% with same native service and D1. The three historical G candidates above are now live (T). Scoped Phase1 exit accepted; limitations and independent physical-device gate remain unchanged. No claim of exhaustive coverage.
