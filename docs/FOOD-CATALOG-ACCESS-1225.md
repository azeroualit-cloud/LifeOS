# Food catalogue read/editor access state — f336a68

Evidence-first, local synthetic production adapter only. The existing fixture supports selecting an explicit target path and still uses the real production worker with generated credentials and synthetic D1 records. No real records, no denial POST, no unauthorized-write simulation.

A queued search debounce while a current food editor is open deterministically triggers a catalogue read. The browser test opens an authorized synthetic food and edits a draft in its actual form; only authorized seed creation generates POST. On base f336a68 an actual 401 left old editor visible (count 1), even though q.data was cleared. The same test now reports editor count 0. Actual Access 403 also hides the editor, and the sole POST is authorized seed creation.

Ordinary 503 is distinct: current draft is preserved, save disabled, and no new POST. Explicit same-scope verified search recovery preserves draft and normal authorized save. The baseline already preserved the draft through ordinary failure; the correction retains that behavior while preventing stale dispatch.

Correction: explicit nutrition.food-catalog family in the existing scoped transport, typed isFoods response, shared lease and READ_DEADLINE_MS, exact search key and epoch for retained data. The editor view is keyed by shared epoch and denied state, command journal scope and allowScope come only from verified data, no auto replay. Pending retry requires explicit verification. Changed or missing edited source blocks save and keeps the draft available for deliberate cancellation/reload. Import controls continue existing workflow and receive scope only while verified; import protocol itself, Nutrition diary and native food API are not modified.

Existing food catalogue and web-import browser suites use the real authenticated synthetic stage instead of bypassing adapter proof; existing assertions retained.

Verification: build passed; Chromium compatibility suite 7/7 plus separate final access-and-D1 suite 6/6 (overlap of two access checks: 8 distinct Chromium cases and 3 backend D1 cases). Cached WebKit all 3 access cases passed. No denied POST was dispatched; no deploy.
