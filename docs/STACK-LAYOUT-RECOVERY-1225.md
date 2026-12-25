# Supplement Stack recovery outside customizable cards

Base: `6982144`, local authenticated synthetic D1 only. The existing journal and
server receipt protocol are unchanged. No production changes.

## Reproduction

A real record of a two-item Stack was applied successfully (HTTP 200); browser
response was deliberately dropped after application. Both rows existed and the
session journal held the exact pending request. In the baseline, a legitimate
saved hide or reorder of the Stack card removed the recovery status and button;
reload did not reveal them, and ordinary diary entry remained enabled. Both new
regressions failed waiting for the visible recovery button. Re-enabling and
opening the card manually could recover, so this was a recovery visibility defect,
not demonstrated loss or server duplication.

## Correction and evidence

Nutrition page owns the controller and existing scoped journal independently of
card rendering. Page-level pending recovery remains visible through card close,
hide, reordered layout and reload. The validated diary scope identifies the
journal owner; Stack reads must match that scope before rendering Stack records
or sending commands. A failed Stack read with a pending journal offers a read
retry. Existing hide/reorder preferences remain valid and stored unchanged.
There is no automatic command replay. Another diary add/edit/date change is
blocked while a Stack record is unresolved (a configuration-only journal is not
itself a diary record); active draft/resolution also cannot be discarded by a
layout change. The existing mutation hook and exact command protocol are reused.
The Stack GET remains page-owned after hide; this is one scoped read, not a second
controller or write.

Authenticated Chrome regressions prove card close, accepted hide/reorder, exact
same durable journal after reload, zero automatic replay, one manually retried
identical request, still exactly two rows, journal clearance and re-enabled add
with preference intact. Existing Stack, food catalog, manual diary, history,
portion, pin and shared/approved geometry tests passed (25/25 total). Default
nutrition y/height measurements remain exactly at approved B values and no CSS
or backend change was made.
`npm run build` and the existing actual WebKit stage 2/2 passed after formatting; both new Chrome regressions rerun green.
