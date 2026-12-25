# Movimenti access evidence — 09f326f (test-only)

Synthetic production-adapter tests, no runtime changes, no live data. The local fixture seeds two independent databases with unique production identity and principal, uses the real production worker, and signs a synthetic Cloudflare Access JWT from generated keys. Session denial is produced by removing authentication (401 password mode; 403 Access mode). Resource 403 is separately produced by sending an A-scoped command to an independently authenticated B dataset; no response status is mocked. Reference: adapted fixture from ad341d1.

Explicit command from this worktree:
    npm --prefix web-next run build
    node --test web-next/tests/movements-access-evidence-browser.mjs

This is intentionally red evidence, not a normal '*.test.mjs' suite until the family migration. Four cases:
- GET 401 after successful verified list: old category selector visible, enabled (count 1), search input still shows prior text. List rows go away, but the cached summary and scope remain.
- Lost create receipt: first synthetic POST applied (200), exact A-scope journal persisted. GET 403 from absent Access JWT; retry remains enabled and emits a second POST. Real adapter refuses 403, exact command body unchanged, A journal unchanged, database movement count stays one, no duplicate write. This is a UI authorization-gate flaw, not proof of unauthorized database mutation.
- Ordinary 503 (fixture identity mismatch without changing session): unsaved form unmounts and restores blank on successful same-scope refresh; zero POSTs. Distinct from authorization denial, this is local draft loss.
- Authenticated resource 403 (A command to B with valid asserted identity): adapter refuses, A and B have zero matching writes; exact A journal persists, retry remains enabled without verified revalidation.

Scope/command paths: MovementsPage keeps stale state summary and scope in useState, overwritten only by successful data. Filter lock does not include confirmed denial. Main commands use classify/create/edit/destination/desk journals; retry buttons currently check saving/loading, not denial. Create journal is durable in localStorage under origin-scoped 'lifeos:v2:<A scope>:create'; other journals are session-scoped. POST x-lifeos-scope is verified by backend write guard, hence the denied POST has no unintended persistence.

Migration plan after shared Catalog lease review:
1. Bind Movimenti family to verified session/resource lease; clear display and deactivate prior scope on actual session or resource refusal, preserving journal bytes in their original scope. Resource refusal must isolate this family, unlike session refusal.
2. On ordinary failure retain only same-key validated draft/context (not a new principal or mismatched query), visibly stale, write controls disabled pending explicit verified revalidation. Avoid remounting valid local drafts when temporary data disappears.
3. Accept a scope only from verified response metadata and decoded scope consistent with the lease. Hide old search/filter/catalog if no lease; migrate all five journal command paths, quote subresources and late callbacks to same generation guard. No auto-replay.
4. Retry exact original request after explicit same-scope verified recovery. A newly verified scope never receives old draft/journal or late receipt side effects. Keep independent route shell usable according to shared resource-denial behavior.
5. Turn evidence into green regressions and cover permission/session loss, scope switch, ordinary 503, exact replay and no duplicate database effects, no production deployment until integrated approval.

## Migration verification (shared access lease)

The red-only evidence remains available in standalone commit d8e7275 on 09f326f. The integration branch transforms those assertions into the green normal suite:
    node --test web-next/tests/movements-access-browser.test.mjs

- The family registry is explicit, shared transport accepts only adapter/DTO-matched proof, and secondary quote/suggestion reads use independent family tickets bound to the current Movimenti lease and expected scope. No separate local authentication authority.
- All five existing journal names and request IDs retained. On temporary 503, same-key same-epoch form stays mounted and writes are blocked; confirmed session/resource refusal removes old scope data. A new scope/epoch resets filters/editors; late A applied receipts cannot reopen the B editor or rebind journals.
- Explicit revalidation before retry; actual session-denied UI dispatches no additional POST. Same-scope recovery replays exact persisted command at most on user action; one movement, receipt and cash event. Resource denial is local, independent Calendar remains accessible.
- Optional suggestion adds scope validation only when existing header is supplied. Legacy no-header suggestion still functions. Modern own scope works, wrong scope refuses without persistence. Quote scope mismatch is rejected and retains the draft; an explicit exact matching quote is needed to enable expense submission. No new business calculation, schema, or routing changes.
- Affected browser tests are migrated from direct synthetic dispatcher to real locally authenticated stage adapter; existing ledger/category/privacy/geometry/data assertions retained. The standalone edit seed obtains a verified scope, and lost response interception forwards the exact authentic request.

Final verification: production-shaped 7 access cases + existing Chromium browser suites (30 browser cases total) and 2 backend D1 cases, combined 32/32 passed, build passed. Cached WebKit selected exact 3 access cases (session401, 503 draft preservation, wrong-scope quote and recovery) passed 3/3 with no browser download. No live release or persisted production records touched.
