# Phase 1 - State audit and acceptance (source audit 7bef98d)

Companion to REWORK-1225-DESIGN-EVIDENCE.md. State semantics are required where applicable, not seven decorative screens on every route. No production changes.

| Route | Existing correctness / risk | Required or contextual acceptance |
|---|---|---|
| Dashboard | Agenda/habits known empty distinct; null calories/budget dash. | Explain partial/unavailable separately; no false zero. |
| Calendar | Month present; personal summary failure/loading passed as days=[] | Separate panel state, retry; never imply no meetings on failure. P0. |
| Activities | Category-level empty exists; zero categories/tasks yields blank. | True empty with entry action, preserve orphan rows and drafts on failures. |
| Nutrition | Food/supplement empty exists; null/zero/partial distinct; period all-null blank graph. | Daily and period states separate; no fabricated amount; preserve inputs, prioritize diary. |
| Finance | Nullable balances/anchor, cashflow unavailable; zero-count needs contextual empty; decoder rejects zero accounts. | Respect domain invariant; no fake balance or empty on invalid response. |
| Bloom | Filtered empty, detail loading/error, conflict notice; parent/detail refresh can unmount drafts. | Preserve draft and exact-key last valid data with a stale indication; no stale overwrite. P0. |
| Health | Averages observed only including zero; all-null graph empty; independent TDEE. | State insufficient observations and show TDEE separate; test null vs zero. |
| Movements | Empty vs no filter matches, command pending/recovery. | Preserve that distinction; exact receipt retry and single DB effect. |
| Budget | Income unknown, partial, uncategorized, empty plans distinguished. | Keep distinction; true no expense vs incomplete coverage. |
| Plans | Empty plans, inactive disables, pending/delete recovery. | Preserve confirmation and recoverable error; no duplicate writes. |
| Analysis | Observed/unobserved/incomplete; absent trend/focus panel vanishes. | Distinguish no signal/no categories vs insufficient history. |
| Categories | Retains previous catalog on failure, blocks writes; unclear zero active/groups. | Clearly label stale, explain zero active/empty group; retain unavailable usage state. |
| Alerts | No signal vs insufficient data vs no logs explicit; rules/preview nested. | Nested states; recurring empty not necessarily sufficient history. |
| Guide | Static lazy route. | Data states N/A; navigation still usable if cached offline. |

Shared audit: all 13 data routes text loading/error; none typed offline/skeleton; no lazy-route error boundary; no state-specific aria-busy detected. useCatalog retains prior data on failure; useQuery drops data, potentially unmounting drafts. Verify source findings on actual fixtures before fixes.

## Additional evidence and pre-implementation tests

- Same-key refresh should not be confused with first-load; ignore late replies for changed key, clear data on changed principal. [React effect](https://react.dev/reference/react/useEffect). Avoid a new stale-data architecture merely for animation.
- Lazy route rejection: [React lazy](https://react.dev/reference/react/lazy) caches the promise and propagates rejection to the nearest boundary. Keep shell/navigation if route fails; retry may need page reload. Test actual failed JS chunk.
- Partial/permission and HTTP errors: [401](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/401), [403](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/403), [Retry-After](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Retry-After). Auth expiry must not reveal stale data across identities. Distinguish forbidden vs expired, no blind retry.
- Disabled semantics: [MDN aria-disabled](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-disabled) and [APG keyboard](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/). Native disabled or explicitly guarded custom control; announce reason. No contrast minimum for inactive components under WCAG 1.4.3/1.4.11, but readable explanation remains our usability goal.
- [WCAG 3.3.4 financial/data error prevention](https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html): applicable operation must allow reversal, checking/correction, or review/confirmation; does not mean every minor action requires confirmation.
- Conflict and uncertain outcome: [HTTP 409](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/409), [412](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/412); preserve current LifeOS exact token/requestId contract. Never add a new protocol just to copy a web pattern.

P0 tests: 200 ordinary calendar + personal endpoint 500; same-key refresh failure with open draft; A->B->A delayed responses; malformed DTO rejection remains unchanged; permission change/cache identity; offline-before-send vs lost receipt-after-commit, one DB write and exact request ID; stale conflict retains draft.
P1: for every applicable data route cold delayed read, successful empty, zero vs null/partial, 500->retry->ready; failed lazy chunk preserves shell. No artificial success screen for read-only pages.
P2: nested panels, state announcement no unnecessary focus shift, native keyboard behavior, hidden personalized layout must not hide critical alert, skeleton decorative and no fake rows; reduced motion. Sources are objective criteria where WCAG applies, recommended patterns otherwise; visual toast/banner, illustration, typography and color choices deferred.

## 07:49 checkpoint (candidate only; no new deploy)

Nas approved continuing the evidence-first top-down work at 07:45. No approval of a particular new aesthetic implied.
- Production exact active batch unchanged: web b3cf65ec-534e-45f8-820d-3c6a5fbd0e6e, native 7e21406d-69c9-4d3b-a7e5-6ac828d4e44a. Safe tail observed authenticated shell 200 and 14 assets 200 at 07:39 on exact web version. API smoke not separately observed in that tail; cron natural tick due 08:07. No additional DB writes by us.
- Calendar partial data corrected after independent red: personal request pending, 500 or simulated network timeout previously looked like a genuinely empty month, hiding a known private encounter. a9effc8 + c86cef4 root: status and keyboard retry above grid, no fake zero, ordinary controls retained, successful true empty still shown. Exact integrated typecheck/build and 7/7 browser (including existing personal privacy/series/activities) pass. No CSS change.
- Package guard 758f999: original accepted modified neutral layout contract, generator, and tsconfig or committed contract drift; red 4/5 with clean/docs test passing, then 5/5 green. Guard now includes all neutral/generated build inputs and checks git errors before allowing artifact use. No runtime difference from guard alone.
- Nutrition isolated structure prototype ec31e22: validated 8 responsive screenshots, diary region reduced from y1236 to y603 at 375px; first row y653 vs proposed 650 target remains red (no assertion weakening). 200% zoom verified real Chrome isolated profile; nav occlusion of focused controls reproduced and being corrected using shared measured scrollport mechanism; no aesthetic work. Agent preparing full IA matrix and pilot evidence.
- Route-failure isolation candidate: real JS chunk failure previously removed navigation shell (red); isolated boundary proves shell and navigation retained, retry explicit and cache semantics validated. Further review/testing in progress; no integration yet.
- Bloom actual ordinary list failure preserves draft (source and browser counterevidence to original hypothesis). Confirmed scope transition retained old editor and could combine prior draft with new scope. Local candidate ecfa5c0 red-to-green but contains duplicated read hook and residual child scope risks; NOT merged. Coordinate shared query typed failure/denied + timeout separately, then re-review Bloom single shared hook and principal-scoped sensitive children. No silent data exposure or deleting persisted notes/journals.
- Exact Xcode run 51738906155 at 07:46 both gates running, private archive only on green, no new IPA yet.

07:51: integrated route boundary candidate 6178fde + 8972369; kept original loading label; exact build and 9/9 related browser cases green (dashboard, finance privacy, routing, release dialog and both actual failed JS chunk cases). Together with calendar, 16/16 targeted browser cases. Both remain local; Nas notified at 07:51. Separate actual nav focus audit started across routes (no code), Nutrition measured focus hook 2/2 on isolated branch. Shared query and Bloom scope review in progress; wait for shared hook and do not merge parallel code. No new release.

07:54: exact shared read resilience 705a0fb integrated, build and 9/9 related browser green including deterministic timeout for headers/body, no auto retries, exact-key race, sticky typed 401/403, actual Finance retry and malformed DTO guard. 10s is a provisional read deadline, not industry requirement or production measurement. UI simulator 1/1 green on exact IPA114 test run; 479 unit tests still running. Bloom cross-session late mutation receipt now independently reproduced; agent adding guard, no final merge yet. Other feature scope risks found in source; read-only architecture audit underway. All route IA matrix and pilot evidence preserved separately in docs/LIFEOS-IA-MATRIX-1225.md and NUTRITION-STRUCTURE-EXPERIMENT-1225.md; prototype not merged because fold target remains 3.3px unmet and style choice is open. Cross-route focus audit found 13 completely covered keyboard controls at 375 and 1 at actual 200%; shared App fix in isolated test. Production unchanged.
