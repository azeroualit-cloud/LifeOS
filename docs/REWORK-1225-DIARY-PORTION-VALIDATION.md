# Phase 1 — Diary portion quantity recovery

Baseline b4def06, real authenticated synthetic Chromium/Workerd D1. No user/production records, domain calculations, CSS, API/contract, layout or ManualDiaryEditor changes.

## Established quantity semantics

- DiaryEditor existing frontend accepts finite positive number (comma converted to decimal dot), no integer requirement. Zero quantity is not a valid new portion or rescale, unlike an explicitly known zero nutrient; undeclared nutrient remains unknown. Backend serving.mjs validates finite >0; grams/ml ≤100,000, non-mass/count units (capsule, tablet, legacyServing and cocktailServing) ≤100. Bone mode requires gram food with integer edible percentage and gross quantity ≤9,999. Exposed allowable metadata excludes cocktail + bone, and supplement bone/cocktail.
- food.mjs derives unit from basis (g/ml), explicit supplementUnit, or cocktail metadata. Standard portions use quantity / 100 against stored per-100 nutrient values, including supplement capsule count; cocktails use count directly, bone mode uses edible fraction of gross grams. rescale.mjs scales stored historical portion once by new/original, preserves unit/known zero/unknown and rejects unchanged, nonpositive/invalid original, or quantity above corresponding server maximum.
- The demonstrated blocker is finite positive input only. Backend upper bounds and unchanged rescale rejection remain authoritative; adding new frontend restrictions or duplicating server constants is explicitly out of scope. No rounding, conversion, unit, value limit, or storage behavior changed.

## Evidence and acceptance

Prior 375 browser inspection: selected capsule, entered 0; quantity field focused, required true, native validationMessage empty, aria-invalid and aria-describedby absent, Registra voce disabled with no explanation. Independent authenticated fixture test red 0/1 waited 10 seconds for missing text.

This is contextual preventative usability (B), not automatic WCAG failure: [W3C 3.3.1](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html) and [3.3.3](https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html) support identifying detected invalid items and giving corrections; actual submitted error (R) would require separate evidence. Text placement/color is not a standard; no visual redesign (T).

Approved narrow change: after quantity interaction, invalid values get plain text "Inserisci un numero maggiore di zero.", linked via aria-describedby and aria-invalid, while existing Save remains disabled. No error before food selection; new selection resets touched state. Correct valid input clears message without changing focus, selection, time or dose; guarded submit respects existing disabled/pending state. No forced scroll/focus, no CSS, no invented limits.

Verification: same authenticated red case passes 1/1 after strict TS/Vite build. Mobile 375 create, desktop 1440 rescale, invalid zero/negative/malformed/blank, invalid Enter zero requests/receipts/rows, fraction 1.5 capsule accepted then original row rescaled to 2.5. Exact HTTP 200 on each valid command, total 2 POSTs/receipts for 2 operations, one diary row. Magnesium 52.5 → 87.5 mg, potassium remains explicit observed zero, quantity/time preserved. No overflow. Existing portion/food/supplement/stack regression run recorded below.
Existing regressions: 17/17 backend cases (46.5s, portion-special, nutrition-v2, food-catalog, supplement-stacks, supplement-stack-record), 6/6 browser cases (37.4s, portion-special, nutrition, food-catalog, supplement-stacks). Native bone/cocktail quantity and nutrient preservation, supplement per-100 conversion, historical rescale/delete, stack atomic lost-response retry and conflict passed. New authenticated case 1/1 in 6.5s. No skips or changed expectations.
