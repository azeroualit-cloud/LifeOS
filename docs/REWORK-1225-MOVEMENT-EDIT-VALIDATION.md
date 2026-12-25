# Phase 1 — Movement edit recovery (date and amount)

Baseline 6f6d543. Actual authenticated synthetic Workerd D1 + Chromium 375×812, no user financial records. No backend, CSS, access lease, API, ledger or production changes.

## Verified baseline

Synthetic expense created using canonical createTransaction, Rome day 2026-12-25. UI EditMovement date set 2026-12-26. Before submission: HTML validity true, max empty, aria-invalid and aria-describedby absent, Salva movimento enabled. Actual keyboard submit generated POST /api/v2/finance/movements/edit → HTTP 400. UI displayed "Modifica non valida o non autorizzata. Correggi la bozza." plus "Aggiorna per verificare i movimenti prima di salvare o riprovare." No field identified, no correction guidance. Original row date unchanged, zero edit receipts. Prior same-form amount 0 silently disabled Save (no field text or browser validation error).

This actual rejected date submission identifies a concrete input-assistance defect under [W3C WCAG 2.2 Understanding 3.3.1](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html) and [3.3.3](https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html) (R: textual invalid item and known correction). Preventative disabled amount with no submission is contextual usability (B), not automatic violation. Exact style/spacing is taste (T); no visual redesign or forced focus.

## Focused correction

Only EditMovement. Backend prepareEdit uses normalizeCreate (civilDay and date <= Rome today); special-edit uses the same civil day cutoff. Client reuses existing core/dto.civilDay (Gregorian day, 20xx) and core/format.todayRome; native date max equals Rome day, explicit date reason and field descriptors, same check at submit. Existing parseMoney supports positive integer cents, max 100,000,000 cents, up to 2 decimal places and comma/dot; amount guidance explains the already enforced range, no new parsing constraints. Existing disabled/name/category guards also honored at submit; no changes to delete, transfer, routing or ledger execution. Generic validation text contains no raw monetary value; PrivateMoneyInput still masks unmounted amount under privacy.

## Red → green

New independent browser test initially failed 0/1 on future Save enabled. Candidate strict TS/Vite build passed; same authenticated test 1/1 green. Browser timezone Los Angeles while max matches backend Rome day. Invalid future/date or amount field text and aria link, preserve focus; keyboard Enter with invalid form sends no mutation. Privacy toggle preserves hidden masked invalid draft and reveals original on explicit toggle. Before valid correction: original row and balance-event snapshots unchanged, zero edit receipts. Valid correction to 43.21 EUR expense saves one actual HTTP 200, one edit receipt and original row identity, exact ledger -4321 cents; description/date/category preserved, no horizontal overflow.
Expanded new test 1/1 green (8.6s), also unsupported date year/blank and amount above existing max. Existing regressions: 11/11 backend (38.2s, edit-delete, legacy-transfer-edit, create-transaction, ledger-id, legacy-plan-resume) and 12/12 browser (83.3s, transfer-edit, durable-create, finance-privacy, movements-access). No skipped or weakened assertions.
