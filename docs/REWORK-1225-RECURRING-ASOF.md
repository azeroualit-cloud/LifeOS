# Recurring fuel alert: current-day cutoff audit

Baseline 9a5167d. Synthetic local Workerd D1 from the existing recurring-alert fixture pattern only; no real user data, production or delivery operations.

## Stable behavior verified
- With 210 and 225 EUR in consecutive closed months, current 220 produces no recurring candidate; actual 300 yields one candidate for stable ID fuel, observed mean 217.50 (not a fixed 100 EUR estimate). Same closed-month focus trend is quiet for 220. Existing native RPC and web DTO agree.
- Renaming to Carburante retains ID/meaning. Explicit recorded legacy zero (sub-cent amount rounding to 0 cents) is observed, so 0 and 225 average 112.50; moving the only old row to objects makes fuel history missing and suppresses comparison rather than filling zero. Archiving with redirect retains historical 300 EUR under fuel but suppresses active recurring candidate. No transfer of historical totals to redirect.
- Recurring compares cumulative actual current-month spending against two or three consecutive closed observed months. It does NOT project pace by days elapsed, and budget estimates remain separate. Existing native paceAbove uses historical total-spending averages, not the current category recurring alert. Do not silently change either product decision.

## New independent red cases
As of 15 Oct 2026:
1. Current 220 already recorded, plus 80 future-dated legacy ISO transaction on 16 Oct. Full-month report correctly totals 300; manual canonical month-to-day rule observes 220 and does not match >280. But recurring incorrectly returns 300 EUR, +38%, despite only 220 recorded through selected day.
2. Current 300 genuine candidate, plus 10 unclassified on 16 Oct. Full-month report is incomplete, but the same future row incorrectly suppresses the 300 candidate on 15 Oct.

Initial independent tests: 1/3 pass, red cases actual 300 candidate vs empty and undefined candidate vs 30000 cents. New authoring already rejects future movement dates (finance-ledger/domain/create.mjs); these are defensive legacy/import/as-of data parity defects, not evidence that production has such rows or that they caused Nas's prior fuel notification.

## Correction (approved after red)
Internal period-report option asOfDay uses the shared exclusive next civil day, constrained to last requested month; only recurring caller opts in. Existing SQL/coverage, default full-month report, historical closed months, category rules and threshold math unchanged. Current partial month excluded from scoped summary reference even when testing a past as-of date. Manual custom evaluation reuses the same nextCivilDay helper, preserving previous correction. Same ISO row becomes eligible on 16 Oct; incomplete future row suppresses only then. Previous archived/zero/missing cases still pass. No changes to native rule activation, scheduling, frequencies, log, inbox, UI or default finance reports.

## Scope of remaining native risk
NativeFinanceAlerts.update uses canonical getFinanceAlertCandidates only when cached NativeFinanceCategories.current is v2; otherwise it still delegates recurringOver to the deliberately legacy estimate-based candidate logic (NativeFinanceAlerts93.swift; existing NativeFinance93Tests.testRepeatedFuelEstimateProducesOneCandidateAndIdentifiesTheEstimate). Source proves fallback exists, not that it ran on installed device. A separate native test-only verification should inspect migration/cache auth/refresh path; do not remove legacy compatibility or modify notification delivery here.

Verification: node --test backend/finance-catalog/tests/recurring-asof-d1.test.mjs = 3/3 including original red assertions, explicit scoped summary/invalid cutoff and repeated read-only snapshots. Serial 16-file regression = 42/42 (133.2 s), including recurring-alert, trends, period-summary, legacy-rpc, native112-conflict, custom-category-observations, alert-custom-drafts, alert-scheduler, alert-settings, alert-log, health-alerts, budget-http, monthly-budget-domain, legacy-overview and salary-budget. No expected result weakened or skipped.
