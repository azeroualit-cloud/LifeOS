# Phase 5 measured local performance and first-load layout correction

Exact previously live web runtime 5dedd1d, docs tree 39dbeca. Isolated checkout,
strict TS/Vite build green. Reused `web-next/tests/quality-lab.mjs` unchanged:
three cold Chromium contexts per Dashboard, Nutrition and Finance Overview,
375x812, 4x CPU, 80ms latency, 1.6 Mbit/s download, reduced motion, synthetic
in-memory D1 via `startLocal` (no real records, auth gateway, remote Cloudflare
or physical iPhone). Refresh click EventTiming is sampled, not field INP; the
lab's historical ready predicate is not a complete all-data-ready measurement.

| Route | 24 Dec final LCP ms (3) | Current LCP ms (3) | Current CLS | Refresh max ms |
|---|---|---|---|---|
| Dashboard | 1948/1896/1904 | 2160/2144/2096 | .06014 | 40 |
| Nutrition | 2444/2456/2452 | 2512/2576/2524 | .04956 | 40 |
| Overview | 1976/1904/1920 | 2096/2100/2120 | 0 | 40 |

Current exact 6/9 LCP <=2500ms (Nutrition fails by 12–76ms); 9/9 CLS <=.1.
Prior CLS0 in all nine, maximum sampled interaction40ms, all nine LCP pass.
Median LCP change Dashboard +12.6%, Nutrition +2.9%, Overview +9.4%; local
sample variation and concurrent host load do not prove a field regression.
Do not label Phase 5 performance fully passed; no threshold changed.

## Size and source inventory (live input, fresh local build)

| Asset set | Current raw bytes | Current gzip bytes | 24 Dec final gzip bytes |
|---|---:|---:|---:|
| Initial index HTML/JS/CSS | 256627 | 80475 | 74454 |
| All 37 output assets including HTML | 563777 | 182263 | 161951 |

+8.1% initial gzip, +12.5% all; initial below 200KB budget, all assets are not
all downloaded for each lazy route. 27 JS files 537683 raw/173657 gzip; 9 CSS
25696/8326; one HTML398/280. Local server sends raw, compression measured
separately, not observed production transfer. Fresh rebuilt old 7acd56b differed
by 8 gzip bytes from archived result (74462 initial,161959 all), raw
238127/505695. Do not equate Vite output with CDN transfer. Current source
inventory (TS/TSX/MJS/CSS files under web-next/src, excluding vendor, includes
185-line generated contract, excludes declaration .mts): 138 files, 16788
lines counted after final trailing whitespace trim; 0 >500, 5 >350:
`tokens.css`480, `MovementsPage.tsx`448, `RulePreview.tsx`379,
`PlanEditor.tsx`378, `BloomPage.tsx`376. Largest authored TSX448. No source
split solely to satisfy preferred 200–350 line range.

## Actual attribution

Additional one cold trial/route with buffered LCP element/size and layout-shift
sources, plus ResourceTiming, on current built runtime and independently rebuilt
7acd56b exact historical source. Final current LCP elements are H1: Dashboard2148,
Nutrition2516, Overview2232ms. Primary GETs start just before or after title
paint and end later; e.g. Nutrition primary starts2508, ends2633. Historical
Dashboard H1 2028, Overview H1 2032, Nutrition H1 2280 then larger paragraph
(empty micronutrients, 2480). Old no shifts on all three. New Nutrition lazy JS
raw49.53k vs39.31k, response end2296 vs2092ms; initial JS244.73k vs227.31k.
Additional lazy dependencies/parse and critical assets are plausible causes;
not a proven isolated cause and not D1 data readiness for the current LCP H1.
No automatic caching or late-loaded primary actions proposed. Optional Nutrition
mode extraction merits a later isolated measured byte/waterfall comparison
only if it preserves action readiness and error/recovery, not assumed benefit.

Only measured CLS source on Dashboard/Nutrition is the trailing
`DETAILS.web-layout-settings` painted before data: Dashboard y221.08 to713.75
(492.67px displacement), Nutrition y381.08 to outside viewport. Overview
uses first-read settlement for its trailing planning settings; CLS0. New
held primary test independently reproduces early mount (0/2 baseline), then
checks first successful read, keyboard-open, unsaved density across ordinary
503 and explicit retry, same element identity, exact saved preference reload,
and cold first-error access/retry. Narrow candidate mirrors existing Overview
pattern: defer first mount to data/error, latch thereafter; no placeholder or
permanent blank space, no changes to preference fetch or scope, no moved primary
controls or CSS. 2/2 new and existing saved/reload/reset/independence test 3/3
combined green. Selector uses direct trailing settings, not micronutrient pin
disclosure. Strict build green. No live mutation or deployment.

## Candidate repeat, same existing nine-run lab

| Route | Candidate LCP ms (3) | Candidate CLS (each) | Sampled refresh max ms |
|---|---|---|---|
| Dashboard | 2984/2348/2468 | 0 | 176 |
| Nutrition | 3504/2944/2676 | 0 | 160 |
| Overview (source unchanged) | 2220/2220/2208 | 0 | 200 |

9/9 CLS zero; removes measured shift. Only 5/9 LCP <=2500ms on this run;
unchanged Overview and refresh timing also worsened substantially, so host/load
variability prevents attributing timing change to the small first-mount fix.
No loading/interaction improvement claim. Candidate step adds just 19 all-output
gzip bytes (182282 total), initial80467. Recheck LCP under quiet repeat before
judging the separate asset-growth hypothesis; no changed budget, no field INP.
The candidate is not yet included in any live or integrated verification gate.

## Quiet serial repeat and optional Nutrition chunk experiment

With no concurrent full browser gate, exact 39dbeca and b8c349e repeated
serially using the unchanged nine-run lab (same throttling). Then the isolated
optional-mode candidate repeated it, also serially. Raw LCP triples (ms):

| Route | 39dbeca repeated | b8c349e CLS-only | Optional-mode candidate |
|---|---|---|---|
| Dashboard | 2128/2128/2144 | 2116/2056/2076 | 2052/2072/2032 |
| Nutrition | 2508/2576/2616 | 2476/2460/2488 | 2368/2392/2360 |
| Overview | 2124/2132/2172 | 2128/2108/2108 | 2100/2100/2084 |
| LCP <=2500 | 6/9 | 9/9 | 9/9 |
| CLS | .06014/.04956/0 by route | 0 all nine | 0 all nine |
| Max sampled refresh EventTiming | 56ms | 56ms | 40ms |

Quiet repeat confirms scoped CLS fix and no demonstrated timing regression
from prior contended run. LCP Nutrition margin on b8c349e only 12ms worst;
optional experiment improves worst margin to108ms and median from2476 to2368
(-108ms, -4.4%). Ready predicate unchanged (not comprehensive readiness):
Nutrition 2912/2895/2914ms -> 2798/2824/2758. Some whole-site timing variation
remains; these local three-sample sets do not establish field INP or causality
for every millisecond. No test threshold change.

Optional experiment loads FoodCatalog, NutritionStatistics and GoalsPanel
only when corresponding explicit mode opens; existing mode/session controllers,
primary diary, manual, portion, stack actions and all domain read/write logic
remain eager/unchanged. Nested existing RenderBoundary + Suspense keep pending
optional load or rejected chunk scoped; cancel to diary or explicit page reload
can recover without sacrificing primary route. A failed module is not silently
retried; valid already-open mode retains the existing draft/read semantics.
This adds a one-time network/parse cost to explicit secondary mode opening;
no prefetch or new caching. It does not delay a primary action's dependencies.

Exact fresh file bytes (Node gzipSync): Nutrition route JS 49589 ->31596
(-36.3% raw), 14350 ->9937 gzip (-30.8%); three optional chunks combined
19978 raw/7707 gzip. Initial global index HTML/JS/CSS 256837 raw/80562 gzip
(+210 raw/+95 gzip vs b8c349e); entire build 40 files 566003 raw/185747 gzip
(+3465 gzip vs b8c349e), but no optional chunk fetched before its explicit mode.
Do not confuse total build bytes with initial route payload. The measured LCP
margin, actual first-load chunk reduction and preserved primary entry paths
justify this narrow tradeoff for review, not a blanket lazy rewrite.

Independent actual network test red0/2 on b8c349e, green2/2 on candidate:
manual/portion entry opens with no optional request, explicit Catalog/Stats/Goals
loads one named chunk each, reopened mode no extra chunk; held Stats import
shows status while main header/Diary remain usable, returning to diary cancels
mode; actual rejected Goals chunk exposes local fallback, primary manual entry
still works, user reload restores mode. No live data or deployment.

Final targeted regression: 12/12 existing ordinary browser tests green plus
2/2 new (14 distinct), including food editor capsule create/edit/log, primary
503 retains food draft, both trailing layout guards, normal diary supplement
scale/delete and 30 micros, selected statistics and known-zero/partial/empty
observations, same-day manual/portion draft retention and one exact recovery,
mobile goals editor syncs shared native DTO/readback, and desktop stats. Strict
TS/Vite build green. No access/private test run or existing assertion changed.
Candidate still requires parent's exact integrated gate before any release.
