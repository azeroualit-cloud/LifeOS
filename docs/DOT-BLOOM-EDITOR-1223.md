# Bloom editor safety — 23 December 2026

Local source base 5a1b0df, no live data or deploy. Existing Bloom
editor opened a full note snapshot and saved it unconditionally. Actual
Chrome/SQLite regression showed a stale note with exactly the same server
timestamp overwrote a newer text (one write instead of zero). The raw
legacy endpoint also returns conflict on a newer numeric expectation, but
the editor previously rendered success. Unknown category IDs outside the
current selector could be silently dropped.

The editor now reads the full record again before writing and compares its
snapshot (works even when differing content has the same timestamp), sends
the original numeric precondition, checks conflict and acknowledgement before
closing, and keeps the original draft with an inline instruction to copy it
before reopening. Existing unrepresented category IDs are preserved. No
automatic overwrite or merging. Another race reopened a modal after the
user closed it; stale asynchronous responses no longer replace the latest
selected modal or reopen a detached one.

Exact source build (release/offline SHA256):
80aed50bd5481030292eaecfffee348f6a60f6768dc581ced94ce78afa0da5c0
b054de89301d64c4709ba6c58f1a35f29300890423a7a31f9f6318bc244f7bd2

Five browser invocations on these exact artifacts: bloom-editor-conflict
(320/375/1440/1792, real SQLite Worker stale same-stamp readback, later
legacy conflict, successful retry preserving text/appunti and unknown
tags), bloom-editor-open-race (close and reversed responses),
bloom-note-editor (4 widths, dark/light, note/body 354px, fields retained),
bloom-markdown (4 widths), bloom-observer-scope (375/1440, zero hidden
visits). All passed. Two new red reproductions observed before fix.

Limits: the old Worker checks its numeric precondition as an upper bound
in a separate read before writing. A concurrent same-second mutation after
client preflight, or one after server precondition, remains a race; no
atomic conflict guarantee or D1 verification. Native-only metadata could
still be overwritten by legacy clients; no integration of the isolated
1b904f7 backend candidate, no schema/data migration. Archive/bulk/trash,
uncertain reply and across-reload recovery not changed. No physical
Safari/iPhone verification. No deployment, source publication or IPA.
