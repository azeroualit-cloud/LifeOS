# Piani: ordinary draft, current category and opening revision

Exact baseline a3ee2d6, isolated authenticated synthetic browser and D1. No
schema/data migration, production use, access/cross-scope or private tests.

## Observed red

1. New ordinary fixed plan draft contained name, type fixed, selected category
   long-c, amount 143.50, start month and interval 3. Explicit same-month refresh
   HTTP503 unmounted it; explicit retry200 restored empty name/amount and default
   kind/interval. Two GETs, zero POSTs and original plan state unchanged.
2. A second ordinary browser archived long-c through the real category editor.
   First browser refreshed its same-month draft: long-c silently became fuel,
   Save remained enabled. With valid future start actual POST returned 200 and
   D1 created the plan with fuel, without any user reselection. This confirmed
   a wrong-category write, not just a theoretical fallback. Initial diagnostic
   used a past start, correctly rejected by backend, then valid future start
   demonstrated the defect.
3. Two ordinary editors opened the same plan name. Second explicitly saved a
   new name; first same-month refresh retained stale local name and Save was
   still enabled using the latest revision. No stale overwrite sent in the
   baseline test. Three independent target tests RED 0/3 on exact baseline.

## Minimal candidate

Creation editor survives transient same-month failures with only ordinary local
form values, opening catalog options and date context. No stale agenda of plans,
fund balance or payment data is retained for rendering; non-create transient
editor behavior otherwise unchanged. Verified current read required by both
form and parent. Capture original plan and catalog revision at editor open;
never replace plan revision automatically. On fresh changed plan revision block
save and allow explicit cancel/reopen. Revised catalog alone on creation must
be explicitly confirmed after current valid selection; no forced fallback,
nonexistent selected category remains visible as unavailable. Confirmation may
review only new catalog revision while opening plan revision still matches.
No automatic rebase, no inferred category, no change to receipt/idempotent
pending/retry or direct resume command paths. Disabled stale payment display
does not show a stale computed quote. Default initial valid category unchanged;
existing normal field validation and authoritative backend checks unchanged.

Independent new cases GREEN 3/3: held retry preserves six fields, one applied
receipt writes expected category/amount/interval; archive requires explicit
current choice and review, exact opening plan revision and freshly confirmed
catalog token, one accepted D1 plan; stale name draft remains but Save cannot
send, remote state unchanged, reopening shows confirmed name. No production
change or deployment.
`npm run build` strict TS/Vite green. Final serial 19/19 ordinary browser tests (three new plus original plan CRUD/atomic payment/delete/resume, fund end, layout, catalog, budget, movement routing and receipt regressions), no failures/skips. No existing test altered.
