# Phase 1 — Manual diary validation feedback

Baseline 337df3b, real authenticated synthetic Chromium audit at 375×812; targeted test at 375×900 and 1440×900. No production data, UI redesign, CSS, API/transport, or domain changes.

## R/B/T decision and initial audit

[W3C WCAG 2.2 Understanding 3.3.1 Error Identification](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html) and [3.3.3 Error Suggestion](https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html) support identifying a detected invalid item in text and giving known correction guidance. A submitted invalid form with generic rejection warrants objective evaluation (R); the following confirmed disabled-save prevention alone is treated as contextual best practice (B), not automatic WCAG nonconformance. Exact visual placement/color is a taste choice (T), not a standard. Use existing form structure, no aesthetic changes and no forced focus.

Actual synthetic 375 audit:
- ManualDiaryEditor protein -1: field focused, required=false, browser validationMessage empty, aria-invalid and aria-describedby absent, Registra macro disabled. Only explanatory text concerns calculation and blank fibre. No reason for blocking.
- DiaryEditor selected synthetic supplement, quantity 0: required=true but browser validationMessage empty, no error attributes, Registra voce disabled. Correcting quantity to 2 re-enables it. Separate follow-up, not changed.
- EditMovement amount 0: disabled Save, no error text/attributes; future date 26 Dec (test Rome today 25 Dec) leaves Save enabled, max/validationMessage absent. Backend normalizeCreate rejects future date. Actual submitted outcome could not be collected within audit stage run; do not claim observed rejection. Separate follow-up.
- AlertRuleEditor empty threshold: disabled Save, no reason/attributes; negative threshold -1 leaves Save enabled despite backend nonnegative validation. Actual submitted outcome not collected, no conformance claim; separate follow-up.

## Narrow approved correction

Only ManualDiaryEditor: explicit field-local range text and aria-invalid/aria-describedby for invalid macros; optional fibre and calorie text says blank is valid. Existing limits (0–10,000 g for macros/fibre, 0–100,000 kcal explicit energy) are unchanged; parser and number conversion intentionally kept, 0 remains valid. Existing aggregate 4/4/9 limit gets text linked to macro and calorie fields; an explicit valid declared calorie value still overrides derived total as before. No arbitrary nutrition constraint, no auto-correction, no restart of draft. Save guard also respects existing disabled/pending state, invalid Enter does not send anything.

## Verification

New authenticated synthetic test manual-diary-validation-browser.test.mjs failed 2/2 on baseline: absent aria-invalid for negative input after save disabled. Candidate passes 2/2 at 375 and 1440: malformed and blank required fields, known zero, optional blanks/errors, derived-cap explanation and declared-energy override. Description points to exact error node; correction preserves focus/name/time, clears block, saves 20/30/10 once via actual HTTP 200 with one receipt and one DB row (290 kcal, undeclared fibre null); zero writes/rows before valid correction and no horizontal overflow. Strict TypeScript/Vite build passed. No other editor modified.

Existing regressions also passed: 14/14 D1 manual-diary, nutrition-v2 and nutrition-goals (46.9s); 2/2 browser manual-diary (create then edit same row) and nutrition-goals (42.7s). New authenticated tests 2/2 in 42.1s, no skipped tests or weakened assertions.
