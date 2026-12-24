# LifeOS rework: release gate (local candidate, not production)

## Fixed boundary
- Candidate: React/TypeScript/Vite assets + modular backend; the sealed historical HTML is reference only, never a build input.
- Production web/native Worker, production D1 and existing IPA remain unchanged. Current native-test shares production D1; it is **not** staging.
- Local candidate uses Workerd/Miniflare, synthetic DB and synthetic auth. It deliberately refuses any DB not marked synthetic. Do not copy real data into it or weaken the guard.
- User approves a single coordinated cutover after full staging, not individual reversible local changes.

## Rehearsal (from clean checkout)
1. npm ci --prefix backend/finance-catalog and npm ci --prefix web-next.
2. npm run build --prefix web-next
3. npm test --prefix backend/finance-catalog
4. node --test --test-concurrency=1 web-next/tests/*browser.test.mjs
5. node backend/finance-catalog/tests/benchmark-10k.mjs
6. node web-next/tests/quality-lab.mjs
7. node backend/finance-catalog/local/rehearse-rollback.mjs (expected BLOCK on unsafe historical Worker, not a pass). The new emergency test checks a safe read-only freeze over the same canonical dataset.

Do not change expected values, skip a red test or report a stale result. Test exact commit and archive SHA256 of each artifact. Independent checkout for review.

## Before staging in Cloudflare
- [ ] Create or select clearly separate D1 and Worker names/bindings, no production ID anywhere. Explicit authorization before remote changes; use synthetic data.
- [ ] Compare actual deployed schema inventory (DDL only, no private records) with additive manifest. Old runtime may already have web_food_tombstones, web_foods_updated, lo_revision110 and incompatible revive trigger; manifest adopts only enumerated objects with identical tokenized DDL and preserves their rows; it removes the precisely matched old revive trigger in the synthetic migration. Unknown or different schemas block. Reconcile actual deployed definitions and preserve receipt/history. Do not adopt blindly.
- [ ] Inventory legacy Bloom trashed_at reference-epoch values read-only; any normalization is reviewed migration, never getter side-effect.
- [ ] Store deployment secrets in bindings, not files; auth/session scope/Origin/CSP and account isolation tested on both origins, no real data leakage. Production-shaped adapter tested locally: verified dataset marker, principal bound to dataset UUID, allowlisted HTTPS origin, required auth rate-limit binding, old cookie format accepted, shared header only after verification. Real bindings and secret remain unverified.
- [ ] Validate signed/locked version of API, exact native cookie requests, every DTO and old IPA payload. Check Native checklist; no writer without token except safe deterministic create/replay.
- [ ] Native physical iPhone, HealthKit, Apple notification/Widget/Siri/Share and offline crash/retry tests. Correct old food pending, stack/goals clocks, native category IDs, DTO unavailable. No claim Windows compilation.
- [ ] Cloud staging tests with exact built assets, production-like data volume, access log/telemetry free of private payload, quota p95.
- [ ] Audit dependency security (high/critical zero), accessibility (WCAG AA checks plus physical Safari/VoiceOver), Core Web Vitals lab and post-release field measurements. Local lab is not field INP.

## Cutover and rollback
- [ ] **Do not deploy the old Worker as rollback after migration.** Rehearsal showed obsolete category labels and blind stack writes on same DB. New emergency binding read-only blocks all writes and runs conservative SELECT-only wrapper; retains canonical reads, auth and current data, tests switch back without double diary write. This is safe degradation, not a full prior functional release.
- [ ] Build approved forward-compatible rollback release and exercise actual Cloudflare version deploy/rollback on staging; stop writers across both entrypoints and scheduler during switch. Validate exact post-cutover writes and receipt continuity after reversal.
- [ ] Separate D1 backup with verified Cloudflare bookmark/export, restore to disposable clone (never overwrite original after new confirmed writes). Local logical snapshot hash/restore of synthetic legacy tables and sequences passed; not Time Travel verification.
- [ ] Reconcile catalog mapping, budget roles and unknown history explicitly before migration. Compare sums in exact cents, IDs, count, FK, hidden categories, source snapshots; stop on discrepancy.
- [ ] Publish only when the installed IPA can safely operate with API (or coordinated new IPA). If unsupported, require client upgrade and preserve pending edits; no silent drop.
- [ ] Build final HTML unchanged except authorized publication marker <meta name="lifeos-published-release" content="lifeos-rework-v2-20261224">; verify deployed bytes and active domain, marker absent in staging. Popup once per browser only for exact published release. Do not issue misleading changelog.
- [ ] Consent, backup, controlled maintenance, drain pending, migration, deploy both required services, smoke authenticated synthetic/non-mutating checks and native physical verification, monitor error rates. Roll back via verified forward-compatible artifact; no D1 rewind with post-release writes.

Status: local candidate only. No push, no cloud production changes, no IPA produced. See REWORK-1224.md for exact test results.
