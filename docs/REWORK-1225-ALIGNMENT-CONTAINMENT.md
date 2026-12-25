# Alignment Phase 2 — measured intrinsic containment (25 Dec 2026)

Exact baseline 82911db. Actual Chromium synthetic read-only fixture across five routes (Dashboard, Activities, Calendar, Nutrition, Budget) and four widths 320/375/1440/1792. Common Button `Aggiorna` 91.03125×44, block pad6/inline16, geometric text range center dx0/dy−0.66; panel pad16/gap10/heading inset17 (1px border+16), native date/month same pad6/16. Nutrition mobile grid width141/168.5, inline pad6 intentional context, center unchanged. Dashboard habit leading Checkmark center vs text line box delta0.66, actual Activities icon-only 60×44 center dx0/dy0, Calendar 44×44 icon-only dx−2/dy0 (separate correction). Ordinary shift badges pad5/7 and contextual left stripe; no common Badge component inferred. No actual shared Button with custom trailing icon: native date/month/select trailing controls are browser-rendered; isolated actual React Button slot fixture only showed mixed leading/trailing icons gap0 and vertical baseline offset−4.5px (not a shipped route defect; no redesign). Geometric range boxes are not optical glyph mass.

## Objective long labels reproduced and corrected

Domain validators allow routine title 100 chars, food name 120 chars, ordinary task title 160 chars. Valid synthetic unbroken labels reproduced:

| width | Dashboard habit actual width before | after | Food result parent width vs old scroll | after result width |
|---|---:|---:|---:|---:|
| 320 | 1108.56 | 254 | 254 vs 1301 | 254 |
| 375 | 1108.56 | 309 | 309 vs 1301 | 309 |
| 1440 | 1108.56 | 540 | 1130 vs 1301 | 1130 |
| 1792 | 1108.56 | 716 | 1482 vs 1482 | 1300.56 |

Routine root overflow at all widths; food result single label needed horizontal scrolling regardless root width at first three. Independent RED: 320 root 1142 vs320; food scroll1301 vs client254. GREEN actual long text fully wraps, routine D1 toggled by keyboard, food selectable + its chosen metadata also contained. Normal label widths/h unchanged (Aggiorna91.03×44, Normal food112.98×44, normal habit rows254/309/540/716×44); no padding, color, size token or motion changes. Explicit reusable Button wrapLabel variant has intrinsic max-inline-size100% and overflow-wrap:anywhere, only applied to dynamic food results in diary and stack editors. The first broad rule was rejected: floating navigation grew from about 69 to 210.7px and obscured focus. The scoped variant retains normal intrinsic navigation and passes ordinary keyboard focus checks at 375px and actual 200% zoom. No clipping or change to intentional scroll containers. Custom habit parent/strong shrink and wrap; chosen metadata only its own class, not broad category row. 22/22 scoped browser tests green, including ordinary navigation and layout regressions; long cases both themes/all four widths. Existing calendar long event already wraps via own contextual rule.

References: [CSS Text L3](https://www.w3.org/TR/css-text-3/) intrinsic anywhere wrap; [WCAG reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow) and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum), 44px LifeOS stricter than AA minimum. [Apple HIG layout](https://developer.apple.com/design/human-interface-guidelines/layout) and [icons](https://developer.apple.com/design/human-interface-guidelines/icons) separate alignment from optical glyph compensation; no universal aesthetic judgment. Actual source only, synthetic data and separate fixture explicitly identified. No deploy.
