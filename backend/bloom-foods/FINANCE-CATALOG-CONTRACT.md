# Finance catalogue contract — isolated server candidate, 22 Dec 2026

Current integrated native source does fetch `getSettings("finance-categories")`
(NativeHub95; NativeFinanceCategories.swift) and use dynamic groups. The web
module expenseGroups/LO_AREA likewise preserves historical category strings.
This is not evidence that the actual installed iPhone offers every feature.

The Admin document stores group names and arrays of category strings, optional
income strings. Both readers accept that shape. New category-setting writes
now reject malformed names/items (where previous server accepted non-string
values and the web coerced them while the native Codable reader could reset its
cache). Valid Unicode/custom names, duplicates accepted by legacy readers,
empty secondary groups and unknown metadata are retained exactly; no
normalization or rewriting of a stored legacy document. Empty {} remains
an explicit legacy reset; UI reset behavior is not changed. The new validation
does not declare old existing malformed data repaired.

Only finance-categories uses an atomic timestamp-guarded UPSERT. Existing
clients can supply their previous (key,doc,modified) arguments. A future client
may send a fourth expectModified token from the last read (0 for absent);
stale expected versions are rejected by SQL even after a competing write
during the original lookup. Category-specific modified advances monotonically
for same-ms commits; other settings' behavior is unchanged. Current client
does not yet use the fourth argument; do not claim stale form protection until
wired. The receipt returns the server doc as before. Test local SQLite and
D1-shaped acknowledgement only, not a D1 deployment/measurement.

Historical backend checked in under manual/build-67 uses its own fixed
financial_categories table (id range 1–10), detail mappings, regex rules and
movement_financial_categories. getFinanceCategoryPeriod selects the stored
classified detail name. A synthetic test executes that exact checked-in query
with already-classified ledger rows: moving and renaming Admin categories do
not rewrite ledger keys, classifications, totals or rules. Historical Benzina
35 remains Benzina even after menu rename to Carburante. This is safe from
silent historical mutation but is not a full stable-category identity scheme:
renames are remove/add, historical readings stay under the old label, and
autoclassification rules still target their old key. The deployed backend
version was not checked, and the historical query is not a live-service claim.

Future migration requires explicit stable identity, display label and
historical alias/mapping; group moves keep stable identity, leaf renames
requires a deliberate semantic mapping or user-approved reclassification.
Unknown/deleted historical keys must remain visible and not be automatically
moved. Read compatibility, alerts, fixed roles (salary, utilities, refunds),
auto-classifier rules, old iPhone, export and period reports need tests before
a migration. Do not silently rewrite history. No Swift/alerts source change.
