# Native period filter capacity with coordinated 16px input floor

Isolated parent 76433a0 (shared header correction) plus exact font source
82b559b cherry-picked as091dd59. Independent filter-only commit follows;
production integration must retain both header and font candidates. No palette,
API/status, form, data or saved layout contract changes.

## Evidence before changing grid

Actual ordinary authenticated synthetic stage, Chrome + Playwright WebKit,
fine/coarse pointers, 320/393/430/767/768/769/1024/1440/1920, both actual
Movements and Analysis period read filters =72 records. With font floor
candidate, actual month control max-content up to202 CSS px at14px and223px
at16 (WebKit); Chrome up to176 at14 (previous default month baseline),194 at16.
20 actual width deficits, no literal box overlap/root overflow. Examples:
WebKit fine393 month175.5 vs223, fine768 164 vs202; Chrome coarse Movements
393 175.5 vs194, 767 176.25 vs194, 768 164 vs194 and 1024 182.265625 vs194;
Analysis Chrome coarse430 177 vs194. A native value can be too narrow even if
its outer rectangle is contained. Independent strict test red0/2 with unchanged
predicate; header matrix already retains its separate body-capacity red subtest.

## Shared correction

Use one semantic read-period filter profile on these two main filter groups,
not unreviewed editor forms. Preserve automatic equal grid tracks and existing
layout maxColumns/density contract. Native intrinsic cannot be a definite
minimum track in `repeat(auto-fit,...)`; choose font-relative minimum based on
actual maximum content measurement: 12em content (202 minus 34 padding/border
at14 ->168=12em; 223 minus34 at16 ->189, just under12em), plus existing two
horizontal padding tokens and 2px total border. Existing160 minimum remains a
floor. On the exact input-floor media use max(12em,192px)+34 =226px when
16px controls. Fine/14 minimum202; font/root scaling retained, no magic device
viewport cap. Shared explicit profile minmax formula still uses this same
`--layout-min`, never overrides saved maximum columns. A narrow group wraps
naturally rather than clipping native field, with 44px targets intact. No
changes to query/filter handlers, order, options, or other forms.

## Verification

Same 72 strict records now green both engines, all20 measured deficits removed;
no actual control overlap or root overflow. Movements fine768 two tracks251px
rather than three164px; coarse393 single361 rather than two175.5; Analysis
coarse430 single364 rather than two177. Available content chooses row count;
wide grids still fill available space and keep user-selected cap.

60 calibrated actual container threshold cases across both engines, both
pointer contexts and both filter groups, at exactly min tracks + gaps minus1,
0, plus1. With fine 14px min202: 413/414/415 for 2,625/626/627 for3,
837/838/839 for4; coarse16 min226: 461/462/463,697/698/699,933/934/935.
Grid count wraps correctly, native width and controls stay contained. Analysis
has three actual controls; Movements four. Real existing settings endpoint
saved each maximum1/2/3/4, reloaded and rechecked actual controls at six widths
320/393/768/1024/1440/1920 (24 cases), exact cap at wide, smaller count only
when capacity requires, no control removed, no old preference changed.

Final combined exact candidate: strict TS/Vite build green, 12/12 Node tests
zero fail/skip (old header-date 3/3 including real 200% zoom; new period
capacity/threshold2/2; saved cap1/1; both engines' all-route header/filter
parent and nested assertions 6/6). The previously strict red body subtest now
green; 288 actual all-route/header and main filter records retained plus30
mixed header thresholds, no assertion altered. Full production package gate
remains parent's responsibility. No deploy, no physical iPhone proof.
