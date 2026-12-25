# Phase 2 read feedback presentation pilot

Baseline: exact local synthetic stage commit `3b87668`. Scope is `TdeePanel` (Salute) and `PlanningSettings` (Finanza) only, not a reskin or a new state machine. See the prior [component ownership map](REWORK-1225-COMPONENT-OWNERSHIP.md) and [design gate](REWORK-1225-DESIGN-EVIDENCE.md).

## R / B / T

- **R - Required:** preserve text, role=status/role=alert, meaningful sibling and reading order, native keyboard activation and the existing secondary Button (WCAG 2.2 [1.3.2 Meaningful Sequence](https://www.w3.org/TR/WCAG22/#meaningful-sequence), [2.1.1 Keyboard](https://www.w3.org/TR/WCAG22/#keyboard), [4.1.3 Status Messages](https://www.w3.org/TR/WCAG22/#status-messages)). No additional wrapper or inferred state. Loading and error are independent, including simultaneous display; do not convert to a mutually exclusive enum. Preserve domain-controlled dirty draft, disabled save, stale and pending receipt behavior, retry = one read, never a write. Browser accessibility snapshots demonstrate roles and names, not a claim of actual screen-reader announcement or full WCAG conformance.
- **B - Contextual:** both pre-existing fragments are identical except for loading/retry labels, and use the same validated query and versioned mutation hooks. A small presentation-only component owns the repeated markup; parents provide explicit text and the existing callback. Alternative: leave duplicates; no runtime defect to fix, but redundant semantic markup risks divergent future fixes. A generic state renderer encompassing authorization, pending mutations, domain-specific absence and conflicts would obscure different policies and is rejected. Acceptance is exact same exposed feedback DOM/order/geometry and behavior, not fewer authored lines or faster loading. The existing native retry button has no explicit type attribute (DOM property submit, outside forms), deliberately unchanged.
- **T - Taste:** no palette, sizes, layout, motion, copy or new visual hierarchy proposed. No decision to make here.

## Baseline vs candidate verification

Independent `web-next/tests/read-feedback-browser.test.mjs` ran against baseline first and passed 2/2 (a preservation refactor, deliberately not a defect-red test). Then unchanged assertions against candidate: 2/2 at 375×812 and 2/2 at 1792×900; local authenticated production-shaped Workerd/D1, entirely synthetic settings. Faults are **actual endpoint 503s** on malformed synthetic settings (TDEE document / planning source cell row); Playwright holds and releases the actual response rather than replacing it. The original bytes and revision are restored for retry. An external valid synthetic settings change proves stale-token conflict after later validated read.

Both routes: initial read -> dirty edit -> held refresh with disabled save -> 503, retained draft, disabled save -> keyboard Enter on native retry -> exactly one additional GET and zero POST -> successful revalidation, same draft, save reenabled -> later stale read, same draft and blocked save -> explicit discard, latest value and normal edit restored. Total exact 4 GET/0 POST per case. Existing authorized save and backend CAS tests remain separately green.

Geometry and accessibility comparison logged by the same browser test: 2 routes × 5 feedback elements/states × 2 widths = 20 baseline/candidate records. All records string-identical (ARIA snapshot, tag, role, text, class, native type attribute/property, direct parent, sibling index, relative x/y/w/h). TDEE status/error at 375: width309, height20.296875, relative x17/y141.375; retry x17/y171.671875, 309×44. Planning status/error x0/y0, 309×20.296875; retry x0/y36.296875, 309×44. At 1792 widths1482, retry heights44, TDEE y80.484375/110.78125; Planning y0/36.296875. These are measurements, not prescribed tokens or universal pixel standards.

`read-feedback-presentation.test.mjs`: exact SSR markup in no-feedback, loading, error+retry, and simultaneous loading/error cases, no wrapper. TypeScript + Vite build passed; both independently lazy-loaded HealthPage and OverviewPage emitted imports to the same ReadFeedback chunk (0.31 KB, 0.22 KB gzip locally), proving real reuse. No calculated performance improvement claimed. Existing `tdee-browser`, `forecast-planning-settings-browser`, `tdee-d1`, `tdee-model`, `forecast-planning-settings-d1`: 8/8 passed. Total candidate executions 13 passed, 0 failed/skipped. No CSS, hook, endpoint, receipt, authorization, schema, preferences or other feature changes. No production testing or deployment.

Reproduce from repository root after installing documented dependencies:

```powershell
npm --prefix web-next run build
node --test web-next/tests/read-feedback-browser.test.mjs web-next/tests/read-feedback-presentation.test.mjs
$env:READ_FEEDBACK_WIDTH='1792'
node --test web-next/tests/read-feedback-browser.test.mjs
Remove-Item Env:READ_FEEDBACK_WIDTH
node --test web-next/tests/tdee-browser.test.mjs web-next/tests/forecast-planning-settings-browser.test.mjs backend/finance-catalog/tests/tdee-d1.test.mjs backend/finance-catalog/tests/tdee-model.test.mjs backend/finance-catalog/tests/forecast-planning-settings-d1.test.mjs
```

For comparative geometry reproduce the browser test unchanged on baseline source/build and candidate source/build, compare only its two FEEDBACK_GEOMETRY lines for each viewport. Do not compare screenshots or bake machine-specific pixel constants into the regression gate.

## BudgetSettings extension (separate slice)

The Budget read feedback fragment has the same R/B/T decision as the pilot: identical role/status, role/alert, native Button and q.refresh. The route uses durable `useCommandMutation` (not the versioned in-memory hook). The pending command action "Riprova stima" and draft policy stay in BudgetSettings; the shared component receives only the read feedback.

Independent authenticated Workerd/D1 browser baseline on `0e76211` and candidate both passed at 375×812 and 1792×900. Actual authorized second client changes rent estimate 500→650 (one receipt); stale original draft 600 save is rejected 409, distinct pending retry disabled in flight. Its read refresh returns real 503 from a temporary malformed synthetic utility configuration (restored immediately). While loading the old draft is visible and blocked; when failed the editor is absent because q.data is null, but the draft is retained and recovers after retry. Keyboard read retry adds exactly one GET and zero additional POST; revalidated draft 600 vs external 650 blocks stale save, explicit discard and reselection restore 650 and permit normal editing. D1 still shows 65000 cents and exactly one external receipt, no stale write. Ten feedback geometry/ARIA/DOM records exact string-equal before/after. Widths309/1482, retry height44, relative y 133.484375/72.59375; same parent and sibling order. Existing Budget mobile save test and BudgetSettings D1 history/CAS test pass; 4 candidate test executions (375 regression + two existing, 1792 regression), zero failures/skips. Build passes; BudgetPage now imports the same ReadFeedback chunk as TDEE/Planning.

RoutineManager not changed in this extension. Its existing stale form disables "Annulla" even though it tells the user to cancel and reread. Actual synthetic stale/read-failure/recovery demonstrated this separate domain behavior, so handle separately rather than hiding it in a presentation refactor.

## Routine stale discard correction (separate R, not presentation)

Actual baseline bf606a3 independently reproduces a blocked recovery path: stale authorized routine edit 409, actual catalog GET503, successful keyboard read retry GET200, old draft remains and stale warning says "annulla e rileggi", but the form's Annulla button is disabled (false !== true, expected explicitly discardable). The form had shared the stale-disabled flag between fields/save and cancel. R: explicit user-controlled discard must work after a validated stale response, without submitting the wrong token or losing draft automatically. B: split only the cancel-disabled flag, retain existing blocked conditions (including loading/read error/unready/pending/saving) and existing cancel handler; unlike auto-discard or force reload, this preserves the old draft until the user chooses. T: none.

Same independent test RED 0/1 before fix, GREEN after: in-flight pending and ordinary 503 cancel remain disabled; after recovery, stale fields/save disabled, cancel enabled, explicit discard returns the latest catalog already loaded and permits a normal new edit. Read retry exactly one GET and zero additional POST, no reload, exact synthetic external receipt/title remains. Added actual unresolved write 503 via synthetic receipt trigger: save and cancel remain disabled after saving ends while the same pending retry is enabled; exact request body/ID replay applies once after fault removed, one receipt and correct title. No auto retry. Existing Routine/Activities browser and D1 historical schedule tests unchanged. Candidate targeted 9/9 suite plus separate pending case 1/1 passed. The read feedback fragment itself is unchanged in this commit.
