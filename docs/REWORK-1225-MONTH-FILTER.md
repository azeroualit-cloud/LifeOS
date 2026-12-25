# Phase 2 native month filter consolidation (read-only slice)

Baseline exact 82911db. Three identical native label + month input + nonempty-change callback copies in AlertsPage, AnalysisPage and BudgetPage. The common behavior is only a page-level month selection, not an editable date field, validation mechanism, custom date picker, or shared route/business state.

## R / B / T

- R: retain native accessible Mese label, input type=month, focus, reading order, existing no min/max/required/disabled attributes, and existing nonempty-change guard. Exact authorized read selects the requested month, no POST, no late result from another month. Budget owns useRoutePeriod/hash replacement and back behavior; Alerts/Analysis own local state; no change to URL/history, query key, data/amounts, or action/notification behavior. Relevant project accessibility invariants: [WCAG 2.2 1.3.2 Meaningful Sequence](https://www.w3.org/TR/WCAG22/#meaningful-sequence), [2.4.6 Headings and Labels](https://www.w3.org/TR/WCAG22/#headings-and-labels), [2.1.1 Keyboard](https://www.w3.org/TR/WCAG22/#keyboard). Browser focus/ARIA/markup measurement is not a full WCAG claim.
- B: one focused MonthFilter renders exact existing native label/input and calls parent callback only for nonempty value. Alternatives: retain three redundant copies (safe but guards can diverge); generic Field (not justified: many editor controls have different validation/type/disabled/reset/side effects); custom picker (unnecessary and higher risk). This improves ownership without changing visual output or adding implicit cross-route state. Three exact consumers only. Calendar/Plans/Movements/edit dates intentionally not included.
- T: none. No color, spacing, size, layout, animation or new control choice.

Read-only source census from 82911db TS AST (121 authored TS/TSX; static call sites, not runtime instances): Button299/67 files, Panel68/51, Metric15/6, ReadFeedback6/6, roles status88/44 and alert64/47; labels203/54, inputs125/46, selects57/34, textareas7/6, PrivateMoneyInput17/10. 142 plain label + one direct control (91 input/33 select/5 textarea/13 private money) do not imply identical semantics; 3 raw buttons include primitive/Bloom selection/Dashboard habit toggles and 5 raw panel class tokens include Budget special divs, AccessRecovery, RenderBoundary and primitive. No generic wrapper sweep. Remaining 5 exact read-feedback markup matches include AlertRules, BloomTools, FinancialHistory, StackEditor and AppLayoutSettings; domain state/authorization/receipt/privacy contexts require their own gates, not this slice.

## Verification

Independent month-filter-browser.test.mjs passes 3/3 on baseline at 375×812 and 1792×900; same unchanged tests pass candidate both widths. Actual authenticated Workerd+D1 only synthetic data. Three distinct closed months seeded 7700/12300/45600 cents. Each route: initial actual GET; valid month exact one GET, keyboard/type focus retained; clearing controlled native month restores selection and sends no GET; selecting same value no added GET. Actual response A is fetched and held then B fetched/rendered first, release A late, B remains visible and focused. Alerts exact reference, Analysis last observed month and fixed cents, Budget exact fixed spent cents independent of application calculation. Back from Guide warm-load preserves Budget selected hash and read, while Alerts/Analysis retain plain hashes and reinitialize local state as before. Warm selection sends one exact GET, no increase in history length. Six exact target GETs/zero POST on each route, DB movements unchanged, no browser errors/overflow. No extra validation or state change.

30 baseline/candidate snapshot records exactly string-identical (3 routes × 5 cold/selected/latest/warm/warm-selected states × 2 widths). Native type/value/label/ARIA, focus, attribute values, parent/sibling index, relative label/input rectangles match. Alerts and Budget 168×44 input, label height70.296875 and input y26.296875 at both widths. Analysis existing responsive widths309/487.328125, height44, same y. Measurements only, no visual prescription. TypeScript+Vite pass and all three lazy route chunks import the same MonthFilter chunk (0.23 KB, 0.19 KB gzip locally); no claimed load-time improvement. Candidate 12/12 targeted suite including existing Alerts/Budget layout, period-summary and dashboard deep-link/back/history regressions; separate desktop 3/3, total15/15 executions, zero fail/skip. Existing access-related layout tests unchanged; no new access tests, no actual user records.

Reproduce after installing documented dependencies:

```powershell
npm --prefix web-next run build
node --test web-next/tests/month-filter-browser.test.mjs web-next/tests/period-summary-browser.test.mjs web-next/tests/alerts-web-layout-browser.test.mjs web-next/tests/budget-web-layout-browser.test.mjs web-next/tests/dashboard-date-context-browser.test.mjs
$env:MONTH_FILTER_WIDTH='1792'
node --test web-next/tests/month-filter-browser.test.mjs
Remove-Item Env:MONTH_FILTER_WIDTH
```

For comparative geometry run the same month-filter test against each exact built baseline/candidate and compare the MONTH_FILTER_GEOMETRY lines per width; avoid baking platform-specific pixel constants into portable regression tests. No deployment.
