# Native diary local handoff — Codex quota stopped, 22 December 2026

The native Codex thread `Allinea nutrienti web e iPhone` stopped with usage
limit (reported reset 23 December 00:03). Last message: 48 local tests passed,
including concurrent web insertion during initial import; incomplete receipts
and recovery after interruption remained in progress. No Xcode or D1 test.

Read-only snapshot of original checkout at exact HEAD
`c370b25694fbffabd5b1557b181950a4d3291383`; it had exactly these four changes:

- backend/bloom-foods/bloomfoods.mjs (SHA256 ce0c40dbe7de30922c34f382a519f50e7337c24572f29932ad38a37e8c59fcfd)
- native-next/Sources/NativeFoodDiarySync.swift (b28cca3cee15a046f95af6dec7a1f26777a727f4db987fceb23cf9c466d40740)
- native-next/Tests/NativeFoodDiarySyncTests.swift (257bd224208f0d5200931b7c9a88aa309b691269fdc67fb90b5f024d55baa155)
- backend/bloom-foods/tests/diary-initial-import.test.mjs (untracked synthetic fixture, b59457ee4ef7fc7998650eafc4d9451ad25cf9c076f2762dd08ccea3bc0af32a)

Transferred byte-identically onto isolated `dot/codex-diary-resume-1222` at
that exact base. Original HEAD, status, diff and source bytes verified
unchanged before/after. No private files, records, credentials, derived HTML
or app state transferred. This checkpoint preserves Codex's unfinished code,
not a new Dot implementation or integration with other candidate branches.

Reproduced exact 48 Node tests on the copied source:

```
node --test backend/bloom-foods/tests/*.test.mjs web/tests/core.test.mjs web/tests/diary-mutations.test.mjs
```

Guarded missing-only import is additive and protects already-existing web
rows and tombstones from initial phone history writes. Existing client
changes add per-event local UUIDs, sync re-entry guard, resume logic and
XCTest source. No Swift compiler or Xcode on Windows; syntax reported by
Codex, tests not compiled/executed. Follow-up to review incomplete/uncertain
receipts, duplicate IDs, local intent across lost response, legacy race and
cursor limitations, in separate commits only. No push/deploy/IPA/merge.

## Follow-up backend receipt candidate

The copied Codex implementation accepted generated IDs on missing-only
import, validated as it inserted (a later invalid row left earlier writes),
checked only uppercase/lowercase/original UUID variants, and returned counts
without precise insert receipts. Four independent new regressions were red.
The candidate prevalidates the full input, requiring stable explicit IDs,
safe revisions and rejecting duplicate logical UUIDs or exact legacy keys.
An additive nonunique NOCASE index supports UUID-only lookup; legacy arbitrary
IDs remain case-sensitive. Ambiguous historic UUID aliases are rejected before
writes, not merged or selected, with per-row recheck for concurrent ambiguity.
The existing legacy import path (without missingOnly) is untouched; ordinary
save/lookup legacy variants remain a separate audit issue. No actual migration.

Each missing-only row uses a local transaction containing insert-only
`INSERT ... RETURNING id,modified,revision` and authoritative conflict read;
no aggregate success is inferred from a missing result. The response adds
`inserted` receipts and keeps `saved/skipped/conflicts`; the probe explicitly
advertises `missingOnlyReceipts:1`. A simulated committed insert whose receipt
is lost produces an error, and retry returns the unchanged existing row rather
than overwriting/duplicating it. Another test inserts then changes the row
before response and proves the receipt represents the inserted version, not
the competing version. Preflight rejects malformed requests without a single
new row; an unexpected later DB failure may still leave accepted earlier rows
and must be retried. D1 RETURNING, batch result shape/atomicity and index
creation/query cost require separate local D1/staging confirmation; no real
DB operations. The exact deployed route may differ.

All 8 focused SQLite tests and 53 Node combined pass. Backend idempotency is
not end-to-end native recovery: a persistent local attempt identity/journal
is needed to distinguish a prior successful insertion with lost reply from a
newer remote change when the user made another local edit before retry. The
current native initial-import conflict path could otherwise restore the server
row and acknowledge the newer queued edit. Continue this design only with
Apple verification; no speculative durable journal in this checkpoint.

## Staged native receipt consumer (uncompiled)

Narrow follow-up `NativeFoodDiarySync.validatedImportReceipt` requires explicit
inserted/conflict arrays, exact per-request UUID partition (no duplicate or
unexpected identities), typed positive modified tokens and matching inserted
revision/stamp, typed conflict revision/deleted flags, and consistent counts.
For guarded import it uses returned inserted version for the separate server
revision cache, never guesses zero from an aggregate count. Experimental
missingOnly without new receipt capability does not downgrade to ordinary
history overwrite; older real Worker without missingOnly keeps its legacy
path unchanged and retains the documented concurrent-insert race. No broad
journal or cursor/HealthKit changes.

Added staged XCTest cases for malformed/missing/duplicate/mismatched receipts
and a new queued local edit during an aggregate-only unconfirmed import; it
must remain pending and transfer incomplete. Updated the in-memory Server
fixture to emit capability/receipts. 24 XCTest methods in the class, none
compiled/executed on Windows. The same pre-existing local Swift tree-sitter
parser used by Codex reports no syntax errors in the two Swift sources; this
is not typechecking, simulator or runtime validation. Combined 53 Node tests
remain green. Original Codex HEAD and SHA256 of all four source/test files
rechecked after this work, byte-identical; exact original dirty status remains.

Explicit remaining safety risk: after an insert actually commits but its
reply is lost, the backend retry sees that ID as occupied and cannot prove
whose intent it represents. A newer queued local edit created between attempts
could be restored away by existing native initial-import logic. The new
receipt validation preserves pending edits on the incomplete response in the
same attempt, but does not solve cross-attempt durable event identity. A
persisted attempt journal and matching server mutation receipt protocol, with
XCTest/HealthKit restart and retry tests, remain required before claiming that
end-to-end condition safe. Cursor ties/cap, account/endpoint scope, D1 and
installed iPhone remain independently open. No merge or deployment.
