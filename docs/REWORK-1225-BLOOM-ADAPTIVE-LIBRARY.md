# Bloom adaptive unselected library (25 Dec)

Exact live-input tree 939966e, isolated fresh TS/Vite build. User's desktop
screenshot showed a 285px library next to unused `Apri una nota` panel. Actual
synthetic baseline confirmed shared `.bloom-layout` always allocates
`minmax(230px,285px) minmax(0,1fr)` above740; empty detail renders only prompt.
No overflow: the fault is wasted browsing space. No private records accessed;
fixtures are thirteen ordinary demonstration notes, including an intentionally
long title and long body. Zero detail fetches until selecting a note.

## Evidence and narrow layout contract

| Viewport CSS px | Baseline library / empty pane px | Candidate library px | Note columns | First/last card y before -> after |
|---:|---:|---:|---:|---|
| 320 | 288 / 0 | 288 | 1 | 561/2064 -> 561/1992 |
| 393 | 361 / 0 | 361 | 1 | 507/1989 -> 507/1917 |
| 768 | 285 / 211 | 512 | 1 | 507/2010 -> 453/1843 |
| 1024 | 285 / 458 | 759 | 2 | 515/2018 -> 391/1123 |
| 1440 | 285 / 863 | 1164 | 3 | 531/2034 -> 353/854 |
| 1920 | 285 / 1343 | 1644 | 5 | 531/2034 -> 353/585 |

Chrome synthetic measured before/after; actual WebKit candidate also 1/1/1/2/3/5
columns, no overflow. At 1920 library used only17.3% before; now100% of
available layout width. 13 notes visible in three rows, layout height2220.69
->701.39px (fixture, not all record counts). Mobile first card y unchanged.
Baseline independent width assertion red, four wide breakpoints failed; green
candidate retains complete note order, card title and existing preview semantics.

Approved approach: ordinary no-selection has full-width library, no dummy detail
panel and no auto-selection or new detail request. Grid uses existing panel
profile's 300px min and gap token, auto-fit/minmax; real notes only, DOM order
unchanged. Existing category management, views, search retained and group
adaptively; existing Import/Tools panels share width when sufficient. Selected
or new note still uses existing master/detail (285px desktop list, single-column
notes; existing mobile hides list while editing); layout-only wrapper divs use
`display: contents` there, keeping underlying controls and draft sessions mounted.
Existing blocked/session branches unchanged, no access modifications. No palette,
API, business rules, metadata, persistence or preference contract changes.

Existing Bloom preference `previews.maxColumns=1` accepts only `auto`; numeric
columns are not actually supported on this release. Do not invent a numeric
preference or change backend validation/rollback. Existing saved compact density
and preview-hide document honored, restored after real save/reload; compact grid
uses existing 6px gap. All titles/order remain; no preview rendered when hidden.

## Exact verification

- 12 container threshold records per engine, actual panel min300/gap16:
  615/616/617 =>1/2/2; 931/932/933=>2/3/3;
  1247/1248/1249=>3/4/4; 1563/1564/1565=>4/5/5.
  No root overflow, controls >=44px, long title wraps, order unchanged. These
  are container widths, not guessed viewport breakpoints.
- Actual keyboard chosen-note select makes exactly one detail read; selected
  desktop list remains285px/1col. Unsaved fake draft + dismiss close keeps
  exact draft, explicit discard returns ordered full-width grid; synthetic
  original body unchanged. Mobile selected/new note modes retain detail-first
  (list hidden), explicit back restores compact hidden-preview browsing, no
  extra detail fetch/no note mutation. Saved prefs write only through existing
  validated document endpoint. No automatic detail fetch on initial/reloaded
  browse, no new note/card content invented.
- New tests 2/2 Chrome and 2/2 actual Playwright WebKit (Windows, not physical
  iPhone); existing ordinary Bloom browser suite 3/3 including long actual
  40k-character paste/save/readback, Markdown safety, separate notes/tags/files,
  unsaved search/navigation confirmation and category create/rename. Strict
  TS/Vite build green. No private/access/cross-scope or dispatch test; no deploy.
- Actual synthetic same-width screenshots `before-1920.png` and
  `after-1920.png` both1920x950; `before-393.png` and `after-393.png` both393x852.
  Captured with exact same fixture, theme, widths, no real records. Inspected
  after screenshot: real card rows and existing actions occupy space; no
  aesthetic/palette overhaul or physical device claim.
