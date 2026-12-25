# Preserve ordinary same-day Nutrition draft on transient read failure

Base `cf9fcee`, isolated authenticated synthetic Workerd. No production changes.

## Independent reproduction and acceptance

A real manual diary editor initialized for 2026-10-15 was populated with
synthetic name, 27.5 g protein, 48 g carbohydrate, 13 g fat, time 09:47. The
ordinary page refresh was allowed. A controlled HTTP503 on the exact selected
GET unmounted the editor. Explicit retry HTTP200 reopened the form with all
initial defaults (empty, 0/0/0, 12:00). The date remained 2026-10-15 and no POST
or database write occurred. A selected two-capsule draft has the same defect.
Both new tests independently failed on the exact baseline (`0 !== 1`: draft
field absent), not a data/receipt simulation failure.

## Narrow correction

Nutrition page binds the local editor descriptor to the verified day/session
that opened it. The same form stays mounted and disabled only while this same
day is awaiting a normal transient read (network/timeout/server/rate limit), or
retrying; cached diary totals are not rendered. A new status explicitly tells
the user the draft was kept. Submit is also guarded at the page boundary against
unverified day/data and the matching editor context. Changing the selected day
still clears the editor (existing behavior) and cannot reuse a draft across
dates. Existing sticky denied handling and nontransient invalid reads continue
to hide/discard the form; no access/scope testing or auth change in this slice.
No change to the shared query, mutation journal, nutrition calculations, goals,
Stack state, pin settings, CSS, API or backend.

Authenticated browser tests verify both manual and selected-portion drafts on
503, disabled fields + action, no stale diary summary, zero POST/DB changes,
held explicit retry with form intact and disabled, then the exact same values
on HTTP200 and one real valid applied receipt, exactly one added row, expected
quantity/energy and date/time. Changing to a different day opens fresh form
and never reuses prior draft. No automatic retry or write. The exact existing
form validations and scope-sensitive server tokens remain authoritative.
`npm run build` passed. Targeted serial actual browser suite: 22/22, including both new held-retry cases, original B geometry, pins, Stack recovery, manual/portion validation, nutrition history, date/hash guards; no existing test changed.
