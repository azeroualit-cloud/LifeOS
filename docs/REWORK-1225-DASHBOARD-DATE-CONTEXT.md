# Dashboard context links (functional correction, 2026-12-25)

## Independent reproduction and decision

Exact original web candidate b4def06 (actual built Chromium, authenticated synthetic Workerd): Dashboard date 2026-10-05 showed that day, but Nutrizione opened 2026-12-25, Appuntamenti opened December 2026, Budget opened December 2026. A typed historical link also fell to Dashboard because App matched the whole hash. This is data-context continuity, not visual preference.

The Dashboard controller already reads nutrition and ordinary events for the selected civil day; budget is canonical selected month, evaluated using today's Rome cutoff, not a fictional historical snapshot. All tasks are **global**, so that link stays unchanged. Calendar has no selected-day model; only the selected month is transferred. No private-event data, layout, CSS, backend, formulas or plans changed.

## Contract

- `#dashboard?day=YYYY-MM-DD`, `#nutrition?day=YYYY-MM-DD`, `#calendar?month=YYYY-MM`, `#budget?month=YYYY-MM` only. Validate 2000-2099, actual date via exact UTC roundtrip, month 01-12, no duplicate/extra params. Invalid context falls back to Rome current day/month rather than invalid API request; no implicit shift between timezones. Plain hashes/legacy aliases retain route defaults.
- Date/month picker replaces current history entry; standard anchor links navigate with authoritative data scope, so Back returns to selected Dashboard day and Forward restores destination. No push per picker change or route remount. Cross-route Navigation remains plain. Scope is not globally shared or persisted to data.
- Existing deliberate date picker behavior preserved (date-dependent editors clear as before). On external same-route hash navigation while a date-dependent editor or exact command is active, preserve current date and draft rather than silently retargeting it; normalize the attempted hash back to active scope. Standard cross-route navigation and existing durable command journals are unchanged. Existing BudgetSettings draft is independent of selected report month.

## Verification

RED on b4def06: historical link assertion expected 2026-10-05, actual 2026-12-25. Typed deep link test failed to find Nutrition. Corrected candidate green, three focused browser tests with actual authenticated synthetic worker, no mock data intercepts. Distinct Oct and Nov foods (321 and 654 kcal) and monthly events; canonical October budget independently computed 120000 - 55000 fixed - 3500 spend = 61500 cents, matches source and destination; browser back/forward, no history spam. Leap day, Rome DST 29 Mar and 25 Oct, invalid day/month, duplicate/unknown parameters, plain navigation and legacy aliases tested from two non-Rome timezone contexts. Same-route layout density draft survives picker update; external hash cannot retarget manual-food draft, verified actual persisted October date.

No production deployment. Nutrition structure A/B remains separate and pending user choice.
