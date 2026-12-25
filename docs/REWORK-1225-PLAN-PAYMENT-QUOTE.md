# Canonical direct plan-payment quote (read-only)

Base `1fd1194`, isolated synthetic authenticated stage Worker and D1. No native client changes, migration, production mutation, or deployment. This adds the missing read capability identified in `REWORK-1225-NATIVE-PLAN-SPLIT-AUDIT.md`; it does not yet fix the native two-step payment editor.

## Why a separate quote

Actual fixture: existing fixed plan started previous month, €100/month, €40 already paid for the current cycle. Paying €170.01 now for the still-unpaid previous cycle is valid; available is €160 at the selected payment month (not €100 from the older cycle). Existing `getExpenseRouting` intentionally selects the cycle from the expense date and omits the already-paid current cycle; it cannot represent this direct payment intent. Red tests against base: typed GET 404 and native read RPC 501, after confirming the old quote omitted the selected plan. Historical creation and pending rows are explicit synthetic fixtures, never real data.

## Contract

`GET /api/v2/finance/plans/quote?planId=...&date=YYYY-MM-DD&cycleMonth=YYYY-MM&amountCents=17001` with optional `competenceMonths` (integer), or `competenceStartMonth` and `competenceEndMonth` for utility bills. Native read wrapper: authenticated, same-origin `POST /api/getFinancePlanPaymentQuote`, JSON array containing exactly one object with the same keys (integer cents/competence, not strings). Both use the same service and return no-store response (not a reservation). Existing `getExpenseRouting`, `getFinancePlans`, old payments, and typed payment endpoints are unchanged. During emergency write freeze this optional endpoint is not newly allowlisted.

Response DTO v1:

```ts
interface PlanPaymentQuote {
  version: 1;
  planId: string;
  categoryId: string;
  utilityCostFund: boolean;
  date: string;           // validated Rome civil date, not future
  cycleMonth: string;     // independently selected, not necessarily date month
  amountCents: number;    // integer, > 0
  competenceMonths: number;
  utilityPeriod: {start: string; end: string; count: number} | null;
  availableCents: number;
  fromFundCents: number;
  uncoveredCents: number;
  firstOpenMonth: string;
  planRevision: number;
  catalogRevision: number;
  clientScope: string;
}
```

All money integers; `fromFundCents=min(amountCents,availableCents)`, `uncoveredCents=amountCents-fromFundCents`. Zero is known zero; unknown/invalid/missing does not return a zero quote. Typed malformed/unpayable/duplicate settlement→400, unverified data read→503; native legacy generic rejection→409. Unauthenticated→401. Quote uses one `planSnapshot` D1 batch, canonical stable category/utility role (including existing estimated-plan semantics), same payable/settlement/availability/distribution helper as atomic `preparePayment`, shared `availablePlanFunds` also used by existing expense quote. Existing fund calculation is month-granular at payment date's month, includes existing posted/deleting semantics and subtracts pending reservations through that month; no new day-proportional calculation or historical recomputation. Quote checks deterministic fixed/goal cycle collisions; actual payment still checks request identity, CAS and commit. It never writes a plan, receipt, cash, policy or reservation.

## Native follow-up and guard limitations

Fetch fresh quote for plan/date/cycle/amount/period as a single immutable intent; verify echoed matching fields, exact integer arithmetic, scope and both revisions. Unknown, stale, failed or mismatched response blocks confirmation. Derive only display/default split from the quote; for bill, select savings ≤ uncovered and open budget months ≥ `firstOpenMonth`; past competence remains independent. For nonbill, only positive recovery amount and sorted month array; all savings omits recovery. Existing typed `POST /api/v2/finance/plans` payment command must use quote `planRevision` as expectedRevision, `catalogRevision`, and `expectedAvailableCents`; no second routing write. That existing typed endpoint enforces both snapshot revisions + fund amount and atomic receipt. Legacy `recordUtilityPlanPayment`/`recordFinancePlanPayment` accepts the final typed allocation fields and exact expectedAvailableCents already, checks current CAS while writing, but does **not** carry both quoted revisions end-to-end. Therefore do not claim identical optimistic guard until direct native typed mutation transport (or reviewed additive revision contract) is implemented. No new write endpoint added. Legacy attach existing movement remains unchanged. Keep one immutable request for retries; a successful commit with failed readback is not a failure of payment, and no new payment ID may be generated for an unknown result. Quote is not a payment-receipt lookup or promise of eventual write success.

## Independent verification

- Fixed direct quote: 16000c available vs 17001c bill, 1001c remainder; already-paid date-month cycle and future cycle rejected, correct prior cycle accepted. Native RPC read equals typed DTO. Exact atomic typed command writes only −17001c once, recovery 501/500 cents in open months, one receipt; retry unchanged matches, changed content same ID fails. Invalid/stale amount/excess/revision rejected unchanged.
- Renamed utility fund `water`→`Idrico`, stable role preserved. 10000c accumulated minus previous 5000c pending reservation; future 9000c pending excluded. At previous payment month known zero; missing plan or invalid amount no quote. Additional 1000c pending before payment invalidates old quote and rejects write without change; refreshed quote 4000c, exact single legacy payment −22179c, covered 4000c, utility savings 5000c and selected open budget months; original competence preserved. Exact same request repeats without extra debit or receipt. Read-only and rejected operations compare entire synthetic plan, movements, balance events, receipt and policy tables plus catalog revision/routing.

Verification: candidate 2/2 new tests, 18/18 combined D1/dispatcher/stage/legacy/native/web routing/plan CRUD/pay tests, zero skips (49.4 s). Exact prior baseline failed on missing APIs only after fixture construction and legacy expense quote exclusion succeeded.
