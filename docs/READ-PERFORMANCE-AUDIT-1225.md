# Read-only preference/data read audit (cf9fcee)

Detached candidate worktree; synthetic authenticated Workerd and serial Chrome
1440px. No private records, access-denial tests, product changes or deployment.
Two untracked diagnostic scripts reproduce: `web-next/tests/read-audit-lab.mjs`
and `read-d1-audit-lab.mjs`. Build succeeds. The browser observation window has
600ms post-action dwell for request counting only; it is not a speed benchmark.

## Observed network counts

| Action | Cold GET | Warm GET |
|---|---:|---:|
| Dashboard | 2 | 2 |
| Nutrition | 4 | 4 |
| Movimenti | 2 | 2 |

Dashboard date change: 1 (day). Movimenti change month: 1 (ledger), search
(after existing debounce): 1 (ledger). Nutrition next day: 3 (day + same pins +
Stack); previous day again: 3. Nutrition manual Aggiorna: 1 (day). Overall 26
requests, HTTP200 and complete body for all; zero observed canceled/failing
requests in settled transitions. No duplicate exact URL inside a single
transition. Every API response `Cache-Control:no-store`, no ETag; route remount
revalidation is deliberate. Local durations 7–52ms across all, not production.
Nutrition post-day pins and Stack are serialized after validated day; each
secondary read measured 7–21ms locally. Example response sizes on Oct15:
741 B day (Playwright responseBodySize), 229 B pins, 174 B Stack; these tiny payloads are not
bandwidth bottlenecks. Browser sizes are synthetic and not user data.

## Backend observed D1 metadata

Direct invocation of same checked feature readers against actual isolated fixture
using a thin read-only instrumentation wrapper, all 51 inspected statements
report D1 meta.rows_read. This counts queries, not HTTP requests or SQL return
rows. Gateway's fixture marker/owner validation adds two statements separately
per browser request; production context differs, no deployment-cost claim.

| Reader | SQL statements | rows_read | owner checks |
|---|---:|---:|---:|
| Dashboard day | 32 | 72 | 5 |
| Nutrition day | 4 | 9 | 1 |
| Stack | 2 | 1 | 1 |
| Layout (each of 4 docs, incl pins) | 2 | 1 | 1 |
| Movimenti Oct | 5 | 35 | 1 |

Dashboard uses four checked domain readers, five owner validations; movement
catalog is a fresh snapshot used to confirm categories/revision; neither should
be removed on assumption. Preference documents were defaults (0 persisted rows)
so collected one owner row each. Real user dataset has different reads/size.

## One candidate, not implemented

Nutrition changes a day while it is still the same page. Its two global documents
are re-requested after selected day validates, yielding three fresh GETs each
switch; manual Aggiorna doesn't re-request them. This is measured coupling, not
an unnecessary same-key duplicate or evidence that caching private data is safe.
The Stack document can be modified on native or another browser. Pins can change
in another browser. Keep fresh reads and version tokens; don't cache stale
settings or cross-scope data to save ten milliseconds locally.

If remote RTT warrants it, use one web read bundle containing the three existing
checked DTOs with explicit per-resource outcomes, keeping all current standalone
endpoints and exact CAS writes. A bundle can reduce day-switch 3 HTTP requests to
1 and remove serial RTT, potentially share owner/read validation within one D1
batch after proving equivalent snapshot and errors. It must not couple failure of
one optional setting to valid diary data, bypass scope proofs, hide pending Stack
recovery, overwrite pins preferences, infer stale success, auto-replay commands,
or change physical/native semantics. Explicit refresh should represent same
freshness policy. Independent red/green tests must include external setting change
between day switches, delayed old day, invalid document isolated from diary,
settings stale token, hidden card + pending journal, no duplicate posts and same
day/known-zero/unavailable semantics. Establish real latency improvement by
repeatable held-RTT local test or production-safe measurements before extending.
No global cache or architecture rewrite justified by this small synthetic fixture.
