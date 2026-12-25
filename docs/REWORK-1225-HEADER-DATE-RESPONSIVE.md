# Native date header responsiveness (25 December)

Exact live input 3fac5e3; local synthetic D1 and fresh Vite build. User supplied
physical Safari overlap screenshots; this diagnostic uses actual Playwright
WebKit iPhone15 Pro mobile profile on Windows and actual Chrome, locale it-IT,
Europe/Rome, date 2026-09-30 (long Italian header `30 settembre 2026`). It is
not a physical iPhone test. The browser boxes did not literally overlap on the
local engines; instead a measurable native intrinsic-width deficit was found.

## Independent baseline and contract

Across 66 records (3 routes x 11 widths x 2 engines), zero root overflow and
literal sibling rectangle overlap. However computed native date max-content
width (temporary cloned control, appearance:auto) was 202 CSS px WebKit and
167 Chrome; Nutrition's equal two-column mobile grid gave date only 141px at
320, 161 at360, 168.5 at375, 176 at390,177.5 at393,188 at414,196 at430.
WebKit deficit at all seven phone widths (61 down to6px), Chrome deficit at
320/360 (26/6px). Native value may paint differently or clip despite its outer
box fitting. Dashboard/Health flex naturally preserved intrinsic width on this
local platform, but WebKit at320 wrapped refresh to another row; desktop
refresh was vertically centered instead of bottom-aligned to date. No claim
that those routes literally overlapped here or that the physical iOS paint
behavior is reproduced exactly.

Acceptance: preserve native date widget and all existing labels/actions,
contain both actual date and button boxes, retain available intrinsic width,
wrap in semantic order when content cannot fit; min44x44 target, no root
scroll or control clipping, same-row bottom alignment, preserve two logging
controls in their equal pair at mobile widths. WCAG 2.2 reflow/target/labels
(https://www.w3.org/TR/WCAG22/), Coder C14/UI-UX Standards: content determines
breakpoint; 44 project touch target is stronger than WCAG's general 24px.
Independent test RED0/2 when intrinsic guard added, WebKit seven failures,
Chrome two; no change to valid geometry assertions.

## Shared correction

`ui/page-layout.css` owns common content-driven date/refresh row used by
Dashboard, Nutrition, Health; max-content flex base lets native date establish
its actual intrinsic width, no device-specific guessed fixed width; at smaller
container refresh wraps and date stays contained. Refresh uses its natural
label width and shared mobile spacing token, 44px height, no giant equally
sized refresh and no hidden/clip workaround. Nutrition groups date/refresh
separately from existing two-cell Add/Macro pair (same DOM and keyboard order,
semantic native controls, no new logic, date handlers or state change). On
wider layouts natural flex groups align to bottom. Other header and segmented
styles preserved. No palette, nav, data, API or persisted preference change.

| Actual width (CSS px) | Nutrition WebKit before/after date | Refresh before/after | Header height before/after |
|---:|---:|---:|---:|
| 320 | 141 / 210.97 | 141 / 71.03 | 202.78 / 202.78 |
| 375 | 168.5 / 265.97 | 168.5 / 71.03 | 202.78 / 202.78 |
| 393 | 177.5 / 283.97 | 177.5 / 71.03 | 202.78 / 202.78 |
| 430 | 196 / 320.97 | 196 / 71.03 | 202.78 / 202.78 |
| 768 | 202 / 202 | 91.03 / 91.03 | 206.78 / 206.78 |
| 1440 | 202 / 202 | 91.03 / 91.03 | 86.98 / 86.98 |

Dashboard/Health WebKit320 date202 ->210.97, refresh91.03 ->71.03; same-row
now saves54px header height (Dashboard206.78->152.78, Health186.48->132.48).
375/393 same header heights, wider date, compact refresh. Chrome320 Nutrition
141 ->210.97 vs intrinsic167. Desktop date/refresh widths unchanged, bottom
aligned. Nutrition logging pair remains same row at mobile; no heading/action
order change.

## Verified cases

78 actual records: 320,360,375,390,393,414,430,767,768,769,1024,1440,1920
(two engines / three routes; explicit 767/768/769 nav transition). Zero outer
rectangle overlap, root/header/date group overflow or intrinsic deficit.
Native date and refresh remain visible/focusable; changing date and pressing
Enter on refresh causes actual synthetic GET200 for all routes and engines.
18 calibrated intrinsic group transition records, width derived from actual
widget+button+gap (not device assumptions): WebKit279 wraps,280/281 fits;
Chrome244 wraps,245/246 fits, all three routes; no date clipping/overlap;
when fit, bottoms align. Real Chrome browser settings200% zoom, viewport640
at physical1280/DPR2, all three header measurements pass. Measured local
native intrinsic width is a proxy for layout capacity, not proof of actual
physical Safari internal rendering; verify on user's iPhone after release.

Final verification: strict TS/Vite build green. Existing ordinary regressions
14/14 (Dashboard confirmed habit and historical date navigation, typed context,
layout drafts, seven Nutrition approved-card/zoom/long-diary/grid cases, Health
absence/zero/partial/read error). A combined first new WebKit run caught a test
fixture race: hash navigation matched the old route's date input before lazy
commit, leaving newly rendered heading `Oggi`. The fixture now waits for exact
route heading and actual selected-date GET200/value before measuring, not a
sleep or weakened assertion. Final exact new tests 3/3 green including both
engines' expanded matrix, thresholds/keyboard GET, actual Chrome200% zoom.
No physical iPhone, production records, API writes or deployment in this work.

## Integrated gate follow-up (23ecede)

The full integrated suite identified two unchanged long-routine label tests
(dark/light) protecting unrelated short refresh geometry: 44px height,
91.03125px width, padding6px16px. Mobile compact refresh (71.03125px) introduced
by the original candidate violated that exact existing contract, although the
routine containment itself remained correct. No test assertion changed.

Restore original shared button horizontal padding for date refresh universally;
only Nutrition's primary logging pair and segmented actions retain their prior
compact mobile padding. Content-driven native date flex wrap remains. Actual
restored WebKit native intrinsic202 + refresh91.03125 + gap6 =299.03125px:
container299 wraps,300/301 fits; Chromium167 +91.03125 +6 =264.03125:
264 wraps,265/266 fits. Both three-route ±1 thresholds still pass. WebKit320
available288 now wraps refresh to next row with full-width native date288,
no overlap/clipping, rather than altering a short action's appearance. At393
available361 date263.96875 +91.03125 refresh fits with bottoms aligned.
Chrome320 date190.96875 +91.03125 fits. This supersedes 71px refresh and
54px height saving at320 WebKit in historical measurements above, not the
intrinsic-width fix. No fixed browser-specific breakpoint or test weakening.
Exact unchanged expanded header matrix 3/3 green (78 records,18 thresholds,
3 actual Chrome200% zoom), strict TS/Vite build green. No deploy.
Both original dark/light routine tests now pass unchanged (2/2), all four
widths320/375/1440/1792, exact original refresh width91.03125/44px and padding
6px16px, habit long-label geometry/focus and confirmed keyboard DB checks
retained. Total targeted result 5/5, zero failures or skips.
