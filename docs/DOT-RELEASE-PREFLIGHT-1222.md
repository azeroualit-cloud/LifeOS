# Release source and preflight audit — 22 dicembre 2026

This audit is local-only. It inspected repository code and recorded release
notes, not live service, private HTML, real records, credentials or bindings.
The current production Worker source has not been downloaded in this audit.

## What the repository actually proves

- `docs/STATUS.md` and `web/README.md` record web release `dc4a500`: first
  version 87e52941, carousel-only follow-up active at the time `9fe1906c-44cb-48af-8d81-4a55923de7ee`,
  HTML SHA-256 `20f561b43ab98d7251e52f96a19b3559d210259c87f5c76fe79d4e5be22b5cfc`.
  This is last recorded, not independently verified current online. Earlier
  effects version `b06bb7eb` corresponds to `e6dee1defd8703f07a8071127149aaa5ca9d909ea631b5210b2b41cb6ba72f6c`.
- `site-effects1222.py` reconstructs from ignored local `source.html` with
  fixed BASE, previous effects LIVE, pre-carousel VERIFIED digests. Publication
  also requires exact passed final digest and byte-identical persisted
  `site-release.html`. `page_range` replaces only APP_HTML in `lifeos`, using
  `deploy-expense-split109.py::page_module` and the shared deployment helper.
  It is not a backend migration. Current source SHA and recorded HTML SHA
  differ from previous release thresholds, so new candidates cannot simply
  use the old publisher by changing an argument.
- `deploy-unified-activities.py::active_module` finds reachable `lifeAction`
  with expected modern fields. `main` compares deployed version to latest
  uploaded version, checks expected DB, transforms selected module, syntax
  checks and compares all uploaded module hashes; attempts rollback on error.
  No helper invocation in this audit. Its transform is a historical additive
  build68 construction from build67, not an upgrader of an arbitrary modern
  Worker. Prefix mismatch / unknown context intentionally aborts.
- `deploy-bloom-foods-93.py` targets **lifeos-native-test** by default. It
  replaces its Bloom block using `LIFEOS_BLOOM_FOODS_93` and the dispatcher
  tail, not an independently reviewed whole-source SHA. Its historical
  transform test on `web/worker.mjs` proves only executable legacy context.
- `deploy-site-93.py` targets the web Worker, injecting a *separate* diary
  block from pinned `site/diary.js`, marker `LIFEOS_SITE_DIARY_93` and explicit
  `/api/saveSettings` dispatch with three arguments. The historical workflow
  obtains that generated file from pinned commit 81816fec2; that commit
  and generated site file are absent in the shallow local checkout. Do not
  re-run the workflow or use the old block as a modern source. Later patches
  may change route precedence. `d1-reads110.py` has separately pinned web and
  native source hashes, not a proof of current online versions.
- Prior project notes record both endpoints sharing one D1. A Worker called
  `lifeos-native-test` is not isolated staging; no real synthetic writes or
  migration validation there. Current native deployed version not established.

## Required gate for future, explicitly authorized release

1. Obtain the exact *active* module sets of both endpoints (not only APP_HTML,
   cached build67 or newest upload after rollback). Verify single active
   version equals content/v2 version, no canary/rollback, matched binding
   identity without logging secrets, and record version IDs + full module
   hashes, entry and reachable graph. Confirm actual response routing; a
   unique APP_HTML match alone does not establish route reachability.
2. In each active activities-serving module, confirm reachable legacy
   saveEvent/splitEventSeries and canonical saveActivity. Compare existing
   range and date validation with candidate 09c6c15. Build a surgical patch
   against those active function bodies, preserve later modules/functions,
   auth, split metadata, current event operations, recurrence and other
   behavior. Do not prepend another whole unified block or re-run old
   transform against an existing marker. If active paths already enforce the
   contract, do not patch them. Test actual recovered sources using only local
   SQLite; run invalid split and Rome DST fixtures before release.
3. For finance category guard a2517c5, verify which reachable saveSettings
   implementation each endpoint actually invokes and exact acknowledgment
   contract. The native Bloom candidate alone does not establish web parity:
   web may still use distinct diary block and three-argument route. Additive
   fourth expectModified token would also require dispatch passing it; legacy
   three-argument clients remain valid but lack explicit stale-form guard.
   Do not replace whole blocks with known historical code or claim both
   protected merely because shared D1 is configured.
4. For diary expectation/revisions generally release compatible Worker first
   only after both old/new client contracts and synthetic receipts pass;
   then exact tested UI. Old Worker can silently ignore expectRevision.
   Real D1 validation and Apple/iPhone checks remain separate. Verify exact
   HTML and source hashes after release, check authentication and actual
   routing without reading real data unnecessarily. Preserve previous known
   version. Recheck active versions immediately before any future upload and
   before a rollback; shared helper currently prepares then uploads, so a
   concurrent release during that interval can race. This audit does not
   modify the network publisher or implement automatic rollback.

## Local preflight candidate

`site-effects1222.py` previously wrote `site-release.html` before reading and
checking offline original/CSP and generating `site-test.html`. On a missing
CSP or transform failure that overwrote the prior good release while leaving
its old matching test artifact. The new local path computes and validates
both complete outputs and checks the offline safeguard survives migration
before either output is written. Prior digest and publication logic unchanged.
This preserves the pair on validation/build failures, not an OS-level atomic
two-file transaction on disk error or crash. The actual existing substring
CSP safeguard is retained; not a new complete CSP parser.

`python -B -m unittest scripts.test_site_effects1222`: seven synthetic local
preflight tests passed, including three red before correction (missing CSP,
offline migration failure, removed CSP) and base/previous SHA mismatch,
stale final reviewed SHA rejected before network, successful pair. All use
temporary synthetic fixtures; URL access is mocked to fail and checked unused.
No publication, credential reads, production content reads, D1 or network
commands performed. No claim that production code currently matches any
candidate. This is safe local preflight only; the publisher's previous
pinned version is not authorization for new deployment.
