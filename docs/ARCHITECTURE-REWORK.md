# Architecture — LifeOS rework candidate (24 Dec 2026)

This describes the canonical rework architecture, in production since the 25 December cutover. Latest verified release at 14:43 Italy: web `ad22837`, native service `2a4b1cf`; exact backend module identical, same D1; development HEAD can be newer and is not automatically deployed. IPA 114 is downloadable and simulator-tested; physical installation and HealthKit verification are distinct. Native successor source integrated locally at 34b843f with exact tested native tree 22e86ac9: 153 selected tests passed in the prior shards, then unchanged isolated benchmark passed; no new IPA. See REWORK-1225-STATE-AUDIT.md for current evidence.

```mermaid
flowchart LR
  Web["Web: React + TypeScript strict + Vite<br/>14 lazy routes"] --> Transport[Authenticated versioned HTTP contracts]
  iOS["iPhone: Swift + SwiftUI<br/>Native views and durable intents"] --> Transport
  Transport --> Gateway["Cloudflare Worker<br/>Origin, cookie, rate-limit, dataset identity"]
  Gateway --> REST[50 explicit v2 API paths]
  Gateway --> RPC[Reviewed native compatibility RPC adapters]
  REST --> Domain[Shared domain services]
  RPC --> Domain
  Domain --> Finance[Catalog / ledger / budget / plans / overview]
  Domain --> Nutrition[Nutrition / goals / diary / food catalog]
  Domain --> Life[Activities / calendar / habits / private events]
  Domain --> Other[Bloom / health / alerts / preferences]
  Finance --> D1[(One D1 dataset, additive migrations)]
  Nutrition --> D1
  Life --> D1
  Other --> D1
  Domain --> Receipts[Stable IDs, exact revision tokens, atomic receipts]
  iOS --> HK[HealthKit: physical-device gate]
  Web --> UI[Shared design primitives, layout, motion and access]
```

## Source map and boundaries

- `web-next/src/features`: feature-specific UI, split by route; components use `src/ui`, data access uses `src/core` and typed DTO decoders. Build output is generated, not an editable monolith. Historical `web/app.html` is not a dependency of the new build.
- `backend/http/dispatcher.mjs`: explicit v2 paths. `backend/stage/legacy.mjs` adapts native RPC payloads into the same shared rules; `backend/production/worker.mjs` uses explicit binding and dataset guards. `domain`, `application`, `infrastructure`, and `http` separate calculations, use cases, persistence, and transport.
- `backend/finance-*`: monetary values use cents, category identity is by stable ID and type, date semantics are civil-date, and paired transfers have one compare-and-set receipt across both rows. Spending averages and recurring alert reference periods come from the backend, not mutable labels or unobserved zeroes.
- `native-next/Sources`: retained SwiftUI app, no React migration. Exact base-revision intent journals for shared mutable data. New modules separate movement editor, activity configuration, personal transport, and proof logic; remaining oversized legacy Swift files are candidates for targeted cleanup after compatibility rather than a second wholesale rewrite.
- D1 legacy tables/history stay unchanged by the rehearsed additive migration. New canonical identity, revision and receipt tables enforce shared writes. HealthKit UUIDs are immutable and tombstoned on delete.

## Release and verification

- `docs/REWORK-1224.md` is the chronological checkpoint; `docs/REWORK-CUTOVER.md` is the coordinated release/rollback procedure.
- `web-next/README.md` gives commands and file locations. Backend, browser, exact real-copy parity, synthetic Workerd with two writable origins, and private migration replay are distinct tests. Simulator is not physical iPhone or HealthKit evidence.
- No production write or new IPA until the exact candidate has passed its outstanding gates. Never use live personal data as a write-test fixture or upload private backup content to the repository.
