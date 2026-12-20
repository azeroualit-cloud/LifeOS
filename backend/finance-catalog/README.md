# Finance category catalog: tested staging checkpoint

Status: reference implementation and offline integration, **not enabled in production**. No customer data, exported Worker, migration, production credentials, or deployment workflow belongs here.

## Contract
- A category has an immutable catalog ID and immutable legacy interchange value; labels and groups can change. Existing movement records are never rewritten by catalog operations. A separate logical version with one undo snapshot prevents stale writes. Archived categories still resolve in history; optional redirects apply to future suggestions, not old records. Undo archives newly introduced identities rather than orphaning any movement that used one.
- Required system roles are immutable and may not be archived. This module protects those keys but does not replace existing downstream budget, routing, reporting, or refund implementations. Ambiguous matches request review rather than silently selecting a conflicting rule. Explicit manual choices win.
- An archive with a future redirect is not a historical merge. Historical merges that rewrite movements are intentionally unsupported. New categories use their initial label as the legacy value; names that collide with an existing or retired legacy value are rejected. Unknown historic strings still display and round-trip.
- The store supports reads, review-only previews, confirmed commits with revision token, and undo via conditional update to a distinct settings key. It requires the existing authenticated database and settings table. Do not expose it through a generic settings write route or accept an unauthenticated caller. This is not a production route yet.

## Verify
- Run node --test tests/catalog.test.mjs with Node 24 (temporary SQLite).
- Run python3 web-preview.py /path/to/authorized/web-shell.html /tmp/lifeos-catalog-preview.html.
- Run LIFEOS_PLAYWRIGHT=/path/to/node_modules/playwright LIFEOS_CHROMIUM=/path/to/chromium node tests/web.test.cjs /tmp/lifeos-catalog-preview.html. Browser-native Playwright installation is also supported. The test intercepts the website and blocks every external host.
- The web bridge is opt-in in the test only; the live Admin screen and production routes are not changed. The staged Admin panel performs rename, move, archive, restore, impact preview, confirmation and undo against temporary SQLite; the actual Nuova spesa form picks from the staged catalog and preserves legacy values. New groups, new categories and rule editing are implemented in the core but not exposed by the staged panel. Without a suggested category its existing required category field still needs manual classification before submit; no invented production sentinel.

## Activation gates
1. Seed explicit stable IDs from approved shipped choices and reconcile legacy labels/aliases read-only. Report unresolved collisions instead of silently merging. Never copy or replace the owner settings automatically.
2. Expose a separate authenticated read method and revisioned write methods; keep existing finance-categories, getFinanceCategoryOptions, getMovement, movement/category record shapes and forecast/utility/refund matching intact. Give Admin preview/confirm/archive/undo flow. Stage against isolated bindings.
3. Build 111 refreshes the old setting but still uses bundled expense arrays and rules. Add a future native decoder/client with bundled fallback, last-good cache, explicit no-suggestion state, manual override and stale/offline sync tests. Run simulator cases with legacy web and iOS fixture parity, then verify reports, rule classification, budget and plan association with read-only comparisons. No upload or IPA as part of this checkpoint.
4. Production swap only once those gates pass; retain old mode/records if rollback is needed. No historical movement edits as a side effect of activation.
