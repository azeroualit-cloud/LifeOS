# Plans web layout — isolated 25 Dec

Base 29c6b9b. User-requested display preferences, not a financial or default-design change. Plans use dynamic domain IDs; no order/hide IDs are persisted, accepted or exposed. A user may set maximum 1–4 card columns and compact density. The original auto-fit geometry continues untouched until a preference is saved; narrower screens may use fewer columns. Density is scoped to the plan-card grid, not editor, header, recovery or LegacyExtras. All obligations, action enablement, read errors, month selector, pending command controls and payment recovery stay visible. The trailing settings controls use the existing bounded per-page CAS service and neutral generated contract.

## Evidence

- Authenticated local Workerd synthetic fixture contains 4 plans, active and closed states, long descriptive name; pending, deleting and posted payments. No real data.
- RED against exact base: browser timed out on missing Personalizza vista only *after* verifying four card names, closed state and enabled deleting recovery; server GET plans layout returned 400 rather than 200.
- Geometry comparison from separate exact baseline and candidate builds with identical fixture, fixed calendar date, dark mode and 900px height: 35 existing element records (header, grid, cards, buttons, metric grids and existing details) at each width 320/375/1440/1792, exact x/y/width/height/text/grid-track agreement across all 140 records; no horizontal overflow. Reproduction: after build run `node tests/plans-layout-geometry-lab.mjs baseline` or `candidate` from web-next; compare generated JSON in TEMP.
- Backend contract tests check defaults, no writes on read, bound violations, attempted dynamic-ID hide/order, wrong auth scope, optimistic CAS conflicts and idempotent retry, reset, Budget isolation, exact unchanged financial DTO and stored plan state.
- Chrome: keyboard focus, save/reload/reset, responsive 1-column/4-column caps, compact padding, all plan data and action availability unchanged; primary API failure/retry, corrupted saved dynamic IDs fail closed with default and no overwrite. Existing payment resume and fund-end tests remain.
- No change in design tokens, global CSS, calculations, payment mutation, iPhone, production or deployment.
`nFinal checks: architecture/contract/CAS/D1 8/8; Chrome 4/4 including prior payment flows, enhanced new Chrome tests 2/2; exact sequential WebKit 2/2. An earlier concurrent build/WebKit attempt timed out awaiting response; no test assertions weakened. TypeScript/Vite build and generated contract check passed.
