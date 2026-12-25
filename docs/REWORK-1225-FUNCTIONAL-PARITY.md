# Dec 25 — functional parity audit (legacy exact release → React)

## Scope and evidence
Source comparison against the archived exact web Worker embedded APP_HTML (SHA-256 `99e435dae122ad4e1b1408c923a83156b2b79a7779eaede14e72cd8dbce05167`) and React base `b5d87b7`. No database records inspected, no publication. Existing RPC-route coverage does not demonstrate UI or workflow parity; these are distinct release checks. Nutrition, notifications and graphics are separate work streams.

## Restored in this branch
- Movements: legacy search covered all transactions in the selected month; React initially only paginated and filtered by category. Restored server-side literal, case-insensitive search (including Italian accents), type filter and cursor reset, bound SQL, explicit refund classification, stable filter on cursor pages and safe editor/mutation state. Red on defect; independently seeded D1 and Chromium cases cover old-page matches, invalid filters, literal `%`, SQL-shaped input and actual refund semantics.
- Admin: legacy movement CSV restored from the existing validated selected snapshot (fixed columns, semicolon, decimal comma, CRLF/BOM, formula-safe string cells); no extra data access. Both selected JSON and CSV tested locally. Full DB recovery is *not* this export.
- Guide: removed obsolete test-only claim from production-facing text. Release dialog: slide now says IF/AND/OR preview evaluates without sending notifications, no version bump or unsupported claim.

## Open parity gaps / acceptance matrix
| Severity | Old capability / current gap | Required proof before calling restored |
|---|---|---|
| P0 UX privacy | **Restored in follow-up.** Old `assetsVisible` / `data-toggle-assets` masks financial amounts; React now has persisted visual privacy. | Dashboard/Finance/Alerts monetary display, charts and input values are masked. Two independent synthetic browser widths and an Alerts threshold/log case verify reload, draft retention and unchanged DB. |
| P1 backup/admin | Old full JSON backup, ZIP across tables, status auth/latency/storage/quotas vs selected allowlisted JSON/CSV only (bounded 10k rows/2MB). | Privacy-reviewed server-side consistent snapshot manifest and documented exclusions, independent row counts and restore rehearsal; no credentials; status read-only and honest failures. Current private operational backup remains separate. |
| P1 Dashboard | Old Bloom rediscovery, next salary estimate, savings target/recent movements and richer task/event actions not present in the new summary Dashboard. | Canonical backend salary estimate and goals; no cloned finance calculations; actions tested with matching dates and existing notes/ledger identities. |
| P1 Stats/recap | Old `renderStats` / `stPeriod` date range and cross-domain comparisons (personal meetings, shifts, expenses, calories), weekly/yearly Wrapped; React Health reports selected metric series and TDEE rather than that comparison. | Independent cross-domain fixture with missing days, small samples, multiple dates; no personal-event leak; Wrapped derived from verified summary. |
| P1 Finance overview | Old `finNextSalary`, cashflow/spending pace and Sankey income breakdown; React has position, cashflow, Budget/Analysis core, not these overview drilldowns. | Canonical report DTO and independently calculated known month totals, actual income separated from estimates, clear unavailable semantics. |
| P1 offline web | Old `device.pending` local persistent queue and read cache; React query clears on error and mutation journal is scoped session storage, not equivalent durable offline behavior. | Open offline, save, close/reopen, reconnect, exactly-once receipt/readback, cancel/retry conflict, clear principal separation. Avoid replaying unsafe legacy blind writes. |
| P2 Bloom | Old rediscovery/pin/zoom controls; current Bloom feature modules have no pin/rediscover matches; current note/collection/Markdown/import/trash paths are present. | Preserve existing identities and fields, verify pinned/rediscovery order and view on reload; no destructive migration. |
| P2 date context | Old shared year/month state; React routes own local dates, so links from one month/day can reset another page to today. | Explicit route/date context verified with navigation, back/forward and reload. |
| P2 theme | Current React tokens use system color preference only; deliberate user theme override not surfaced. | Persistent user theme selection with contrast, floating-only glass fallback and reduced-motion checks. |

Activities/calendar and Finanza category/budget/plans have substantial implemented workflows and tests; no claim of exhaustive parity until old controls, payloads, and outcomes each have acceptance evidence. The open items should not be papered over by a route passing a smoke test.

Privacy is a local visual preference, not encryption or authorization. Intentionally requested exports remain unmodified; API data and arbitrary user-authored text are not rewritten. Stored money fields are masked/disabled while private; revealing values restores the existing draft without writes.
