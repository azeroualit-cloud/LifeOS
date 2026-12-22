# Admin finance categories — acknowledgement and version candidate

The existing candidate Admin checked only `saved === false`, then treated all
other receipts as successful and cleared the draft. It sent three arguments
with the current clock, not the last-read version. Chrome on the actual
bundled synthetic page and current SQLite Worker reproduced stale Admin
Benzina draft overwriting another writer's newer Carburante catalogue.

This isolated increment depends on `a2517c5`, not on the stable-ID prototype.
The current finance-categories read advertises `financeCategoryRevision:1`;
conditional save receipts echo `checkedModified` only when the fourth
argument reached the category SQL guard. Other setting shapes/receipts are
unchanged. Admin uses the expected version only when seen on the category read;
legacy Worker keeps its existing three-argument request and receives no
CAS claim. Capability/echo do not independently prove a deployed service route
was correctly updated; check both endpoints and active routing before release.

Admin now preserves draft on conflict, queued, malformed/missing acknowledgement
or missing CAS echo. An explicit successful receipt must include the same
submitted category document, confirmed modified token, and negotiated echo.
During pending write controls are disabled to prevent duplicate save/edits.
On conflict save is blocked until user chooses Annulla modifiche (discard),
then fetches the latest base. No auto-rebase or merge. Failed initial read
shows Riprova instead of a potentially stale editable default. Existing
unknown document/group metadata is retained when creating the submitted copy;
old empty-group filtering is unchanged. Successful demo copy says demo;
no promise that the installed iPhone has synced. No classifier, alerts,
ledger data, migrations or Swift change.

Browser test at 390 and 1366 mounts the actual generated Admin panel from a
CSP-protected synthetic page, and exercises the delegated controls against
current `bloomfoods.mjs` in memory SQLite (including a competing real write).
Queued and missing/incorrect acknowledgement are synthetic transport responses.
It also executes the actual previous checked-in Worker module at 308e034 for
legacy read/write and confirms no fourth argument. Retry on failed load uses
actual delegated DOM event (outside shell to avoid fixed-nav overlay of the
synthetic panel). No visual acceptance or real account claims.

Reproduce using the existing offline-generated page, CHROME_PATH set:

```
node web/tests/category-admin-ack.mjs web/local-preview/site-test.html
node --test backend/bloom-foods/tests/*.test.mjs
node --test web/tests/core.test.mjs web/tests/diary-mutations.test.mjs
node web/tests/finance-categories-local.mjs web/local-preview/site-test.html
node web/tests/alerts-browser.mjs web/local-preview/site-test.html
```

All passed on this branch: 46 backend tests (includes 9 isolated prototype
cases not required here), 15 web Node, browser Admin and alerts at both widths,
Finance historical/duplicate-rule fixture. Baseline Admin stale overwrite
failed first. Release gates remain exact active route, current Worker + web
pair, old endpoint compatibility, D1 validation and installed iPhone checks.

Integration: cherry-pick only this increment atop a2517c5 if coordinated;
never include parent stable-ID prototype merely because it shares a branch.
`web/features/finance/patch.py` overlaps web-night: replace only its existing
three-line `cat.saved = r.doc || clean; cat.modified`/saved:false partial
patch with the new `category-admin-patch.py` invocation, keeping every
subsequent recurring/trend/other patch and the final return. Rebuild and rerun
actual merged candidate. Do not copy a generated HTML from this worktree.
