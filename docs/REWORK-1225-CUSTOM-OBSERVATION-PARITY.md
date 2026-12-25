# Custom manual expense observation parity — Phase 1

Baseline d7bd542; synthetic in-memory Workerd D1 only. No UI, API shape, rule activation, scheduler/inbox or log changes. No production reads/writes or deployment.

## Three defects reproduced red before code

| Fixture | Authoritative result | Defective evaluator result |
|---|---|---|
| Fuel 35 EUR, separate executed expense 12 EUR linked to income-category salary | October complete=false, unresolved 1200 cents, fuel 3500 cents | match instead of unknown |
| Fuel 35 EUR bare date + 12.34 EUR ISO same-day timestamp; next day 99 EUR; closed month last day 17.89 EUR with ISO offset | Civil-day 4734 cents; month-as-of same day excludes next day; last closed month 1789 cents | same-day value 35 instead of 47.34 |
| Deliberately inconsistent legacy group archived while fuel remains active | Full historical total 3500 cents remains, but new decisions must not use archived group | match instead of unknown |

## Correction
- Shared SQL from authoritative period-report: recorded executed Spesa, supported accounts, amount<0, half-open civil date range, integer cents rounding per row, resolved expense-kind and unresolved missing/wrong-kind category. Report expressions unchanged semantically. Manual day, month-to-selected-day, last closed month now use the same end-exclusive filtering (historic exact ISO suffixes included; don't treat time offset as new purchase date).
- Shared active expense category eligibility (category expense, not archived, present unarchived group), used by existing recurring candidate selection and custom rule save/evaluation. This is intentionally separate from historical classification/reporting: archival does not erase any amount. Normal catalog commands already reject archive_group with active children; synthetic contradictory fixture checks fail-closed behavior.
- Unknown observations remain null; an explicitly recorded sub-cent historical amount rounding to zero is a known zero; no observation even when another category has spends remains unknown. No historical classification changes. Repeat manual evaluation returns identical result and DB snapshot (movements, links, catalog revision/groups/categories, settings, log) unchanged. Missing saved target, wrong target kind, missing group and actual archived category checked.

## Tests
Initial new independent D1 cases 0/3 with exact mismatches above. Corrected expanded four-case suite passed 4/4; includes negative incomplete/unlinked, positive observations, true zero/absent, exact day/closed month bounds and Rome DST-date fixture, category/group inactive/missing. Existing regression command below passed 25/25 (33.8s), including native web/shared period, recurring 210/225/220 vs 300 and missing observations; original IF/AND/OR draft; native112; cron identity, DST, concurrency and legacy settings/log idempotence; catalog archived-history cent totals.

From repo root:
node --test --test-concurrency=1 backend/finance-catalog/tests/custom-category-observations-d1.test.mjs backend/finance-catalog/tests/alert-custom-drafts-d1.test.mjs backend/finance-catalog/tests/recurring-alert-d1.test.mjs backend/finance-catalog/tests/alert-settings-d1.test.mjs backend/finance-catalog/tests/health-alerts-v2.test.mjs backend/finance-catalog/tests/alert-scheduler-d1.test.mjs backend/finance-catalog/tests/alert-log-d1.test.mjs backend/finance-catalog/tests/trends.test.mjs backend/finance-catalog/tests/period-summary.test.mjs backend/finance-catalog/tests/catalog-read.test.mjs backend/finance-catalog/tests/native112-conflict-d1.test.mjs

This does not activate custom drafts or solve mixed-domain atomic snapshot semantics; those remain the distinct explicit in-app lifecycle gate.
