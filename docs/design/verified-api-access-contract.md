# Verified API access metadata (candidate prerequisite)

Scope: shared service-worker adapter only. No UI, new login API, database changes, authorization changes, or deployment. Both production and synthetic stage use this adapter.

| Response | x-lifeos-access-denial | x-lifeos-verified-scope |
| --- | --- | --- |
| API authentication gate refused (Access 403 / password 401) | session | omitted |
| API 401/403 after verified authenticated dataset context (including origin/scope guard) | resource | omitted |
| Authenticated successful JSON API response | omitted | existing 64-lowercase-hex clientScope hash |
| Other statuses, including 429, 404, 409 and 503 | omitted | omitted |
| Non-API HTML/assets/login/redirect, anonymous, invalid dataset configuration | omitted | omitted |

The adapter strips any same-named headers supplied by underlying handlers/assets, then derives these fields from its own verified state. The scope is the same pseudonymous dataset identifier already present in scoped DTOs. It is not a credential, a permission grant, or a session identifier; existing authentication and write guards remain authoritative. No CORS or public caching is enabled. Legacy authenticated JSON RPCs receive additive metadata only; payloads/statuses remain unchanged. No raw identity/email/token is exposed.

A session denial means the authentication gate refused access (including fail-closed inability to verify an Access token), not proof that credentials were wrong. External Cloudflare middleware may intercept a request before this adapter; missing metadata is unknown, not proof of permission or session expiry.

Future client migration (not implemented): only trust exact same-origin adapter responses, validate header format and expected response DTO before deriving an access lease; compare scope header with scope-bearing DTO if present. Track an in-memory generation so late responses from session A cannot authorize session B. Global session denial revokes protected route content immediately; resource denial isolates that resource/family; transient failures retain scoped draft privately. Explicit recovery via fresh authorized read; no automatic replay and no new probe for every page. Existing clients can ignore these headers with no behavior change.

Test: production-shaped adapter exercised with isolated synthetic D1, signed Access assertion plus invalid owner/signature, valid Basic and cookie authentication, wrong Origin and scope, 503/config/read-only, genuine API success and legacy payload. Stage Workerd verifies authenticated header and absence from HTML/login. Tests do not contact production or real Access service.
