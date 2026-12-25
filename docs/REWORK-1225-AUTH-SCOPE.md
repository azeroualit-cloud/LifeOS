# State architecture — authorization and scope evidence (25 Dec 2026)

Status: proposed shared contract; targeted Bloom fix tested separately; server classification candidate and shared client lease are not yet implemented. No claim of unauthorized DB access.

## Observed baseline (705a0fb)
- Bloom actual browser RED: a verified different scope retained prior editor/collection draft; after A's applied receipt was held, B scope was accepted, then late A callback reopened old ID. All corrected in isolated candidate. Ordinary 503 kept draft, confirming original general unmount hypothesis was inaccurate.
- Movements retains prior summary/category picker and scope on failed read; pending retry actions guard loading, not denial. Categories custom reader retains entire prior catalogue for all errors, including 401/403. FoodCatalog and RoutineManager retain old mounted editor despite data-null; PersonalEventsPanel keeps private pending/confirm/editor, hidden during denial but could return on another authorized scope. These source concerns need independent actual browser tests.
- Dashboard, Activities, Nutrition, Plans retain last scope/drafts. Planning/Forecast/TDEE settings can render draft when read fails; nested alerts and legacy panels can hold stale inputs/results. Date/key change can lose exact-key denial. Lower-sensitivity layout preference scopes must also not mix owners. More than one per-route special case is already evident.
- Server writeGuard validates request origin and authenticated scope before mutation; release requires a single configured owner/principal. Scope hash is an opaque dataset identity, not authentication credential or session epoch. No proven cross-account server leak or data corruption. Cross-principal test uses synthetic accepted scope replacement as defense-in-depth.

## Required invariants (R) vs implementation decisions (B)

R: authorization on EVERY server request remains independently enforced; frontend safety is defense-in-depth. Do not display protected old payload after authoritative denial; don't submit old draft under new scope; do not reveal or destroy another scope's journal, and never retry with a new request ID after uncertain original write. No auth bypass, secret or private data in logs. No false success or stale state after asynchronous completion.

B: one explicit authenticated scope/epoch store across React and transport, not 14 duplicated per-route effects. Scope verified only from validated trusted same-origin response, never guessed from local storage, URL or unvalidated DTO. Distinguish:
| Event | Proposed transition |
|---|---|
| Initial authoritative authenticated read | Establish scope + current generation, only accept verified proof. |
| Same-key ordinary network/5xx/timeout/invalid response | Preserve same-principal draft where safe, mark unavailable; no new unsafe write from stale data. No global logout. |
| Genuine session denial | Increment epoch, immediately hide protected old UI, keep navigation/recovery, block mutation/replay. Explicit fresh verified proof to recover. |
| Resource-specific 403 | Block that resource family and its relevant controls/drafts until explicitly revalidated; do not erase unrelated authorized calendar/data. |
| Verified different scope | Increment epoch, remount protected route/editor subtree; do not attach previous payload/selection. Preserve old journal in its own scope. |
| Retry/resolution | Fresh authorized scope + exact originating request ID; no hidden replay. Late read/mutation from previous epoch cannot reauthorize/reopen, change new view, or submit another chunk. Existing server receipt decides real persisted result. |

Actual service adapter: Cloudflare Access authentication denial can be 403 BEFORE verified context; password API authentication denial is 401; forbidden origin/scope/read-only policies also 403 AFTER context. HTTP status alone cannot identify which 403 is global. Unknown external Access response, redirect/HTML or malformed DTO is not verified metadata. Read-only Overview/Health period DTOs may lack clientScope. Existing x-lifeos-data-source is not an auth indicator, particularly synthetic-stage.

Proposed additive prerequisite: after verified server context only, return opaque existing scope as explicit typed response metadata on authenticated API responses; distinguish adapter-generated auth denial from authenticated resource refusal with dedicated machine code while retaining existing status/body/cache headers and authorization. Never expose scope on anonymous denial or HTML; no new credentials, no extra per-page probes. External Cloudflare responses may omit classification; unknown 403 must fail locally and offer explicit revalidation without granting unrelated rights. Confirm with signed synthetic Access fixture and native/password-mode contract before integration. Actual endpoint recovery uses a verified existing scope-bearing read where supported; no new login flow inferred.

## Independent tests before adoption

1. Server adapter red -> green: unauthenticated vs authenticated 403, actual signed Access synthetic token + password mode, existing scope guard/CSRF/no-store unchanged, no hash for denied/anonymous, identical existing body/status. Browser cannot forge proof with input headers. Stage fixture compatibility. External gateway unknown handled separately.
2. Central lease state machine: delayed A->B, old A read cannot flip scope back; known global denial persists through transient failure, explicit fresh proof recovers; resource 403 doesn't block independent authorized calendar; no journal read or POST while denied; old exact receipt retained; no stale UI after late receipt. Test protected route/key behavior before integrating.
3. Vertical-slice actual browser: Movements/Categories, then personal events nested permission and Bloom migration. Confirm old category summary/drafts and retry blocked after real 401/403; normal 503 same scope draft behavior preserved; 403 nested calendar unaffected. Reuse shared hook and gate, delete superseded local branches as they migrate. Do not weaken existing DTO or sync tests.
4. Only after adapters, shared hooks and vertical-slices tested, migrate remaining features one by one and run exact full suite. No broad rewrite or live rollout on speculative root cause. iPhone protocol must remain backward compatible.

T: choice of error banner/inline visual style, wording tone and motion only after functionality/accessibility; none of these change permission or receipt semantics.

Primary references checked 2026-12-25: [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [MDN 401](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/401), [MDN 403](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/403), [WCAG status messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html). These support safe permission decisions and clear failure outcomes, not a prescribed React store or particular UI.
