# Dashboard structure: measured alternatives and approved daily-first

Exact current snapshot 6f6d543. Scope is hierarchy, not reskin. Apple HIG [Design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles/) and [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) support prioritizing tasks and adapting to device space. IBM Carbon [Dashboards](https://www.carbondesignsystem.com/building-blocks/data-visualization/dashboards) distinguishes a big-picture presentation dashboard vs exploration; organize information by importance. WCAG 2.2 [1.3.2](https://www.w3.org/WAI/WCAG22/Understanding/meaningful-sequence.html) and [2.4.3](https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html) require meaningful DOM/focus sequence, not a single prescribed ordering. Context is a personal daily dashboard; no measured usage frequency to claim a universal winner.

Two alternatives use same data, existing dimensions/CSS and groups. Both move Personalizza vista to end, clarify Budget residuo (mese) and Attività aperte (totale) without changing canonical values or configuration names. Existing day context and links to specific period, global Tasks link, saved per-group order/hide/columns/density, privacy and habit commands unchanged. No new task ranking or next-event inference, not part of this phase.

| View (2 ordinary synthetic events) | Original | A agenda + habits first | B metrics first |
|---|---:|---:|---:|
| 375 first habit y | 741 | 467 | 681 |
| 375 agenda y | 459 | 185 | 399 |
| 375 metrics y | 245 | 598 | 185 |
| 1440 first habit y | 386 | 209 | 326 |
| 1440 agenda y | 305 | 129 | 245 |
| 1440 metrics y | 189 | 340 | 129 |

320/375/1440/1792, 0/2/10 event sets, actual Chromium authenticated synthetic Workerd: no overflow in all 36 measured views. Busy 10-event 375: A first habit y765, metrics y896 (both need scroll); B first habit y979, metrics y185. A emphasizes direct daily action; B preserves tracking overview. A is recommended only if primary job is check agenda and complete habits, otherwise B. No artificial hiding/shortening long agenda or decreasing sizes to force above fold. At desktop all 10-event cards fit initial 950px view. Further component density work is distinct user aesthetic decision.

A candidate build passed; 9/9 scoped browser tests green: Dashboard canonical confirmed habit write/unavailable calories, selected date links/back-forward/validity/draft, privacy masks DOM/ARIA, persisted saved group settings. B build passed and measured same fixtures, not a full separate behavioral test suite. Preview Library `LifeOS-Dashboard-Opzioni-Gerarchia.png` shows actual 375 and 1440 screenshots (synthetic only). No merge/deploy/default selection.

## Approved choice (09:25)

Nas selected A explicitly. Ported only the Dashboard source reorder and the two screenshot scope labels to latest 6982144; the earlier options above are historical comparison. No B source, CSS, motion, default preference schema, backend, native or data changes. Existing access, read feedback, date route and pinned preferences not touched.

Independent `dashboard-approved-daily-browser.test.mjs` verifies 24 combinations (dark/light × 320/375/1440/1792 × 0/2/10 events), chronological order even with reversed insertion, meaningful DOM order and exact metric values, no overflow, keyboard sequence and visible focus despite busy long agenda; 10-event 375 metrics y896.42 intentionally require scrolling, first habit y765.42, 2-event first habit y467.05. Original 6982144 fails panels-before-metrics assertion. A newly authored metric assertion initially used innerText on animated digits and saw `1\n0`; source already exposes correct accessible number and concatenated digits, so assert exact aria-label and textContent instead, not a weaker expected count. No production deploy.
Build passed; 11 distinct scoped browser tests green on candidate (9 unchanged regressions + 2 approved-structure matrix cases after exact selector correction), zero skipped. Full root suite and live release remain separate gates.
