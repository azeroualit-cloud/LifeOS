# Nutrition structure B — approved separate cards (25 December 2026)

User explicitly chose B (Card separate) at 09:06. Exact source baseline 6f6d543. Retain the screenshot's content and current macro amount/goal/progress, not an invented remaining value. Separate macro, food and supplement surfaces are intentional. The previous A experiment and its <=650 first-food-row hypothesis remain preserved in isolated f99cb32 (docs 4e6eb09): A was y636.78, B is y686.78. B trades 50px for explicit card boundaries; no numerical threshold has been changed in existing tests and no fabricated pass is claimed for A's threshold. The B-specific acceptance is visible add action and recognizable initial food row on the representative 375px viewport, plus ordinary scroll access, card separation and all controls/data accessible. At 320 normal scroll is needed.

## Scope

- Default DOM sequence: civil day and add controls; separate macros card, foods card, supplements card; then independent companion column of micronutrients, Apple Salute and stack tools at desktop. Settings last. Existing catalogue/goals, stats, editor and sync actions retained. No CSS/palette/dimensions, animation, backend, BMI, nutrient formulas, DTO or data migration changes. Existing layout specification remains unchanged.
- Saved order/column configuration is not overwritten: custom order/explicit rail columns retain the prior grouping; hidden items, macro order/columns/density honored on both configurations. Original summary still shows the existing four lowest observed nutrient percentages and accessible 30-row disclosure; there is no per-nutrient pin list in the current layout contract. No claim of new pin capability. Missing/partial observations unchanged.
- Current date/deep-link and same-route draft guards from f8c1640 preserved. FoodCatalog lease, DiaryEditor, ManualDiaryEditor, and their contract validation unchanged. Shared global floating-nav inset only, no duplicate observer.

## Actual geometry, identical synthetic fixture and original CSS

| Width | First row begins y | Add button y | Micros y | Overflow dark/light |
|---|---:|---:|---:|---|
| 320 | 796.09 | 174.78 | 1122.47 | none |
| 375 | 686.78 | 174.78 | 959.16 | none |
| 1440 | 430.38 | 47.48 | 188.98 | none |
| 1792 | 430.38 | 47.48 | 188.98 | none |

375 nav starts y733; only start of row in initial viewport, action buttons require scroll. Independent desktop companion rail begins with macros rather than below diary; no fixed max-size/padding workaround. Compared with original pre-hierarchy root y1169.89 with same 375 fixture, B gains 483px while retaining actual card boundaries. Original preview library artifact `LifeOS-Nutrizione-Opzioni-Struttura.png` B is accurate; latest geometry same.

## Evidence-first basis

W3C WCAG 2.2 meaningful sequence, focus order, reflow and resize require accessibility, not one universal visual ordering. Apple HIG design principles and layout prioritize primary tasks and responsive fit; NN/g common region and progressive disclosure support related actions and details. Card separation is the user's explicit preference, not objectively superior. Existing Phase0 evidence retained. See B-specific authenticated synthetic browser tests for actual DOM, navigation, long diary, keyboard, 200% Chrome zoom and preference regressions. No deployment in this branch.

Verification of exact candidate tree: TypeScript + Vite build passed; 33/33 scoped browser tests passed (0 failed/skipped): 7 B-structure tests incl actual Chrome zoom 200% (640×450 and 640×470, DPR2), 8 same-fixture widths/themes, 5 long rows keyboard edit/delete and focus not obscured, long desktop independent rail (primary height 1108.52/1027.33px while companion remains y188.98, 221.70px), saved layout, date links/history/guard, FoodCatalog lease 401/403/503 + CRUD, manual and diary validation, goals, stacks retry/conflicts, swipe, shared styles and layout preferences. No full repository/native/production gate inferred.
