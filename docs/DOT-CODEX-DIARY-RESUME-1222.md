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
