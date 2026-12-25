# Phase 1 route/state evidence matrix (25 Dec 2026, ab7c10a)

Companion to `REWORK-1225-DESIGN-GATES.md` and prior chronological state audit.
Verification inventory, not a phase-complete or production claim. Exact source
and named existing test assertions reviewed; no duplicate full-suite run.
One new ordinary synthetic reproduction below. No private records.

**Legend:** T = current source with specific existing test evidence (the named
scenario, not exhaustive); P = behavior exists but incomplete/test scope narrow;
U = ordinary scenario unverified; X = independently reproduced gap; — = not
applicable. Skeleton `C` is contextual/deferred, not zero-content placeholder
requirement. Every data route has a real loading/status and error path in source,
but neither presence of a role nor a passing route-navigation smoke proves
all failure/empty/disabled or offline variants. `L` in Offline = tested **lost
confirmation/uncertain write**, not demonstrated real airplane-mode recovery.
All true browser-offline transition/reconnect scenarios remain unverified in
this inventory; generic network failure/timeout was exercised by shared query
and specific tests, not a distinct offline label on every route.

| Route | Empty / unknown | Loading | Skeleton | Error | Success | Disabled | Offline | Conflict |
|---|---|---|---|---|---|---|---|---|
| Dashboard | T absent nutrition, daily agenda | P status | C prototype isolated | T missing nutrition not zero; P whole-read | T confirmed habit | P pending blocks habit | U | P receipt/stale guard, no targeted ordinary habit conflict |
| Calendario | T personal vs unavailable; day/month | T partial personal, primary | C | X unsaved ordinary event on 503; primary/personal retry T | T event/shift/series | T reversed time, day selection guard | U | P tokens; series checks, no exhaustive stale draft |
| Attività | T no categories/tasks/orphans | P primary; T routine | C | T empty/read failure + routine recovery; P primary active task draft not proved | T CRUD, drag/drop, routine | T bulk confirmation, routine pending | L routine | T routine stale/discard; P ordinary task |
| Nutrizione | T no observation vs zero/partial, 30 micros | T held retry, selected-day race | C | T manual/portion retained on 503, pin fallback, stats retry | T create/edit/delete/stack/pins | T manual/portion bounds and pending | L stack exact journal | T stack and pin stale, ordinary specific cases |
| Finanza overview | T null vs complete net worth, historical missing | T held/timed-out primary, planning | C | T timeout/retry and planning draft | T planning configuration | T timeout releases refresh; unknown enabled bonus refused | U | T planning stale draft |
| Movimenti | T filter no hits, full-month search | P primary; scoped retry | C | T ordinary 503 keeps draft and blocks save | T create/edit/bulk/transfer | T validation and pending | L lost create receipt after tab close | T stale quote/suggestion, command recovery |
| Analisi | T no reference/no observation/known trend | T held actual primary and preference | C | T 503/retry preserves category | T read result only; layout write T | P refresh/category selection | U | P CAS layout; no domain mutation |
| Budget | T salary unknown/incomplete and no plans | T estimate panel and primary status P | C | T 503/layout recovery | T estimate and month history | T required visibility/pending | L estimate receipt | T stale estimate and draft |
| Piani | P empty plan text; actual populated coverage stronger | P status | C | T saved layout read failure/recovery; P unsaved editor on same-key failure | T atomic payment/resume | T inactive/pending/delete recovery | L existing pending payment resume (not proven offline) | P revision checks; no complete stale-edit case |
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
  `event-series`, `routine-config`, `read-feedback-command`. New X below.
- Nutrition: `nutrition-draft-refresh`, `nutrition-period-absence`, `nutrition`,
  `nutrition-pins`, `stack-layout-recovery`, `supplement-stacks`,
  `diary-portion-validation`, `manual-diary-validation`, `nutrition-approved-separate`.
- Overview/Analysis: `overview`, `overview-cls`, `query-deadline`, `financial-history`,
  `observation-states`, `period-summary`, `read-feedback`, `webkit-stage` (controlled
  Analysis readiness). Analysis eligibility remains ambiguous where DTO lacks count;
  no false all-clear and no duplicated client threshold computation.
- Movimenti: `movements-access` only ordinary transient/error/command assertions
  counted here; `movement-filters`, `movement-create-validation`,
  `movement-edit-validation`, `durable-create`, `transfer-edit`, `routing`,
  `suggestion`, `movements-web-layout`.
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

## Highest-value uncovered ordinary state (new evidence)

Actual authenticated synthetic Chrome at 375px, Calendar selected date Oct15.
User's ordinary **new recurring event** form contains title, notes, date, start,
end, location, repeat frequency and end date. Explicit refresh of the same
month followed by controlled 503 unmounts the editor. Explicit retry re-opens
an empty default editor: title/name, notes, times, place, weekly repeat and
end date are gone; selected day stays Oct15. Two GETs, zero POSTs and original
calendar event count unchanged. This costs a complete multi-field event draft,
without any write uncertainty. Source: `ActivityPage` conditional `editor &&
data` gating local `ActivityEditor` state, analogous to previously proven
Nutrition defect. Ordinary primary task draft shares this component but wasn't
independently reproduced; shift/event series/categories/other editors are not
claimed corrected. The new isolated lab is untracked only, no runtime changes.

Recommended narrow next evidence-first slice: retain only the same-month ordinary
event draft across transient read + held explicit retry; block writes while
unverified; do not restore stale agenda or cross-period drafts. Fresh category
validation and existing expected tokens remain authoritative; current form
uses view categories, so don't blindly reuse an entire stale DTO. Prove exact
fields, repeated dates, single applied receipt and zero write before recovery.
Require separate regression of the ordinary task create/edit using shared editor,
and preserve Calendar selected-day/monthly, shift, recurrent series, all existing
category/routine/saved layout behaviors. No change to private encounters, auth,
notification logic, CSS or broader state hooks. Await review before coding.

## Honest exit status

14/14 routes inventoried with specific evidence links. This completes the
coverage inventory deliverable, not the Phase 1 exit gate. Skeleton is a
context-dependent experiment, not a reason to block ordinary functioning.
Offline end-to-end before-send vs after-commit needs independent coverage where
commands matter; first-load geometry and stale-read scenarios still partial;
actual ordinary draft gap above is red. Do not report a percentage or represent
source presence as a verified acceptance. Phase 2 aesthetic/component decisions
remain separate and no production action follows this report.
