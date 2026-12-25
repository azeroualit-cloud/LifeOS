# Shared header alignment, all routes (25 Dec)

Exact live input c824975; source inventory 13 header definitions /14 actual
routes. User reported Calendar desktop native Month field 13px lower than
adjacent buttons. Shared `.page-header,.actions` inherited `align-items:center`
on desktop; page-layout's bottom alignment was only inside mobile media and
bespoke date groups. A labeled field's 70.296875px outer box vs 44px button
makes the expected center offset 13.1484375px. Actual independent Chromium and
WebKit baseline: Calendar1440 input y52.296875 to96.296875, five buttons
39.140625 to83.140625, exact13.15625px bottom delta; no literal overlap. Same
failure five desktop widths768/769/1024/1440/1920 in Calendar, Overview, Budget,
Plans, Alerts (both engines). Old 91.03125px refresh/padding contract retained.

## Per-route and reusable source inventory

| Actual route | Header control contract / baseline |
|---|---|
| Dashboard | date + refresh, existing date grouping; aligned |
| Calendar | month, refresh, shifts, encounter actions; mobile day + toggle; desktop mixed row failed |
| Activities | same file but buttons-only; aligned |
| Nutrition | date + refresh then logging pair, intentional nested groups; aligned |
| Finance Overview | raw date + refresh; desktop mixed row failed |
| Bloom | refresh/create buttons-only; aligned |
| Health | date + refresh, existing date grouping; aligned |
| Movements | create/refresh buttons-only; aligned |
| Budget | reusable MonthFilter + refresh; desktop mixed row failed |
| Plans | raw month + refresh/create; desktop mixed row failed |
| Analysis | single refresh; filter grid below header |
| Categories | create-group/refresh buttons-only; aligned |
| Alerts | reusable MonthFilter + refresh; desktop mixed row failed |
| Guide | static heading, no controls |

MonthFilter used by Budget/Alerts headers and Analysis period grid. Calendar
and Plans have necessary custom month handlers (reset editor/session-specific
state); do not change handlers merely to reuse markup. Overview raw date also
keeps max=today validation. `.filter-grid` already bottom-aligns label/field
boxes and its child div gap; Health/Nutrition observation `.period-filter`
already uses shared flex-end + equal touch period group. They are semantic
body layouts, not arbitrary `.actions` to globally restyle. Editor form grids,
category rows and other panel actions outside this contract unchanged.

## Shared correction and actual acceptance

One `ui/page-layout.css` rule for direct semantic header action groups at all
widths, `align-items:end`, max-content date/month label flex basis with bounded
width, bounded title and actions, no clipping/forced equal columns. Existing
nested date group retains flex-grow and Nutrition paired logging layout.
Normal `.actions` outside headers unchanged, no palette/height/padding/logic.
Actual Calendar1440 all six controls y52.296875..96.296875, original button
widths including refresh91.03125px. Native values selected long Italian Sept;
other four mixed headers also zero same-row bottom discrepancy.

Independent baseline red0/2 on all-route scan; final ordinary authenticated
synthetic stage 288 records (2 engines x 14 actual headers x 8 widths plus
four actual body filter groups x 8 x2), sizes320/393/767/768/769/1024/1440/1920,
real WebKit and Chrome, no physical iPhone claim. 224 header and 64 body filter
row alignment, containment, no overlap, root overflow, controls >=44px green
both engines. 30 calibrated actual mixed header threshold records: field
max-content + actual native refresh + gap, minus1 wraps, threshold/+1 aligned;
WebKit long month threshold260px, date304; Chrome month278, date254. Existing
header-date 3/3 including 200% zoom and both original long-habit tests 2/2
unchanged assertions green. Strict TS/Vite build green. Test fixture initially
waited for CategorySelect on direct local adapter without proper synthetic
session (not product defect); final switched to existing ordinary authenticated
synthetic fixture so actual filter fields are present. No private events opened.

**Separate known red, not waived or shipped:** strict body native-capacity
subtest remains red in Chrome Movements filter at768/769: allocated164 and
164.328125px versus actual native month intrinsic176px at14px font; no literal
outer-box overlap, but potential native value clipping. WebKit body capacity
subtest green. The assertion remains explicit and independent, not removed
or skipped; full combined release must also correct this grid after measuring
coordinated 16px mobile input typography. Shared header row acceptance green
both engines; combined test still red because of this retained subtest. No
speculative grid minimum or saved column cap change here. No deployment.
