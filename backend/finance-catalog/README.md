# Finance category catalog: tested staging checkpoint

Status: Admin and Nuova spesa run against the catalog over real HTTP on a loopback-only test server with fresh synthetic, persistent SQLite. **Not enabled in production or deployed to a hosted staging service.** No customer data, exported Worker, migration, production credentials, or deployment workflow belongs here.

## Contract
- A category has an immutable catalog ID and immutable legacy interchange value; labels and groups can change. Existing movement records are never rewritten by catalog operations. A separate logical version with one undo snapshot prevents stale writes. Archived categories still resolve in history; optional redirects apply to future suggestions, not old records. Undo archives newly introduced identities rather than orphaning any movement that used one.
- Required system roles are immutable and may not be archived. This module protects those keys but does not replace existing downstream budget, routing, reporting, or refund implementations. Ambiguous matches request review rather than silently selecting a conflicting rule. Explicit manual choices win.
- An archive with a future redirect is not a historical merge. Historical merges that rewrite movements are intentionally unsupported. New categories use their initial label as the legacy value; names that collide with an existing or retired legacy value are rejected. Unknown historic strings still display and round-trip.
- The store supports reads, preview, confirmed commits with revision checks, and undo through a distinct settings key. The stage-specific RPC requires an explicit synthetic database, staging enablement, verified authentication and same-origin JSON POST, with bounded bodies. There is deliberately no fallback to the regular site database.

## Verify
- Run node --test tests/*.test.mjs with Node 24 (temporary SQLite). Includes HTTP authentication, conflict and restart, plus non-mutating reconciliation of Admin, movements and rules.
- Run python3 web-preview.py /path/to/authorized/web-shell.html /tmp/lifeos-catalog-preview.html.
- Run LIFEOS_PLAYWRIGHT=/path/to/node_modules/playwright LIFEOS_CHROMIUM=/path/to/chromium node tests/web.test.cjs /tmp/lifeos-catalog-preview.html. Browser-native Playwright installation is also supported. The test intercepts the website and blocks every external host.
- The web bridge is opt-in on the test server only. Admin can create groups and categories, rename/move/archive/restore, edit rules, preview impact, confirm and undo. Nuova spesa picks from that catalog and preserves legacy values. The test verifies both views over HTTP at two widths. Without a suggested category its existing required category field still needs manual classification before submit; no invented production sentinel.

## Dry-run against the shipped baseline
- The fixed bootstrap in shipped.mjs assigns stable IDs to the approved eight existing expense areas and built-in income keys. It is not a copy of the owner's settings, and does not carry over custom or historical categories. The audited-web parity test verifies exact group ordering and original stored keys when LIFEOS_AUDITED_HTML is set.
- Reconcile using node reconcile-cli.mjs /path/to/aggregate.json. Input accepts Admin groups/income, grouped movement usage rows (raw, shown, type, n), and ruleTargets (legacy, kind). The default output is counts only; --include-labels is for local review. Do not send real labels to CI or put account data in Git. Reads are out of scope for the CLI: it never contacts a live service or writes anything.
- The staged web form keeps the shipped regex heuristics as a fallback; their output is resolved against immutable keys and cannot revive an archived destination. A custom match, even ambiguous or archived, blocks the old fallback. Native integration must apply the same ordering before enabling the shared catalog.

## Activation gates
1. Run the separate reconciliation report on explicitly supplied, read-only aggregates from the existing setup. It flags unmapped entries, label-only candidates and stored/display conflicts; it never merges or rewrites records. Seed from reviewed stable IDs, not copied account data.
2. For hosted tests, provision an independently verified fresh synthetic database and Worker (not through shared-data or clone workflows). The existing native test service is configured to share live storage and must not be used for writes here. Keep existing finance-categories, getFinanceCategoryOptions, getMovement, movement record shapes and forecast/utility/refund contracts intact.
3. Build 111 refreshes the old setting but still uses bundled expense arrays and rules. Add a future native decoder/client with bundled fallback, last-good cache, explicit no-suggestion state, manual override and stale/offline sync tests. Run simulator cases with legacy web and iOS fixture parity, then verify reports, rule classification, budget and plan association with read-only comparisons. No upload or IPA as part of this checkpoint.
4. Production swap only once those gates pass; retain old mode/records if rollback is needed. No historical movement edits as a side effect of activation.

The Foundation adapter in apple-preview is separate from the installed client. Its executable fixture test uses synthetic snapshots generated by the same JS store. It does not certify the iOS UI, Http client, app storage routing, or server configuration.
