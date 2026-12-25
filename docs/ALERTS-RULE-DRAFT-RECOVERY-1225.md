# Avvisi: global ordinary rule draft/receipt independent of report month

Base 3454a79, authenticated synthetic isolated Workerd and D1. No dispatch,
notification changes, production, schema, new mutation protocol, private/access
scenarios. Rule under test is disabled throughout.

## Independent baseline

1. New disabled category rule draft name/category/threshold/time/delivery
   (objects,167,20:45,silent) unmounted after explicit primary report 503;
   retry200 shows no editor and loses entire draft. Two report GET, zero settings
   POST, unchanged rule document and notification log.
2. Actual settings POST200 applies one disabled rule; response deliberately
   dropped. Existing uncertain exact retry appears. Changing report month
   unmounts the controller, removes retry/confirmation; new read shows applied
   rule, one POST, exactly one rule and log unchanged. No auto-replay or proven
   duplicate server rule; defect is lost user-controlled recovery.

Independent RED 0/2 exact baseline: active ordinary form absent and uncertain
button absent on held report month transition.

## Narrow correction

Keep ordinary global `AlertRules` mounted in its existing grid once initial
report is verified, across same-owner ordinary report loading/transient errors
and month changes. Never cache or display stale report/log on failed/changed
key. Existing initial verification and current matching settings read required;
while report not verified disable fresh writes and exact retry, explain status.
Active draft or uncertain receipt is not replaced by a global settings refetch
just because report period changed; normal month change without a draft or
uncertain operation still revalidates settings. The existing versioned mutation
keeps its exact pending token/command in memory; no new replay, persistence,
retry or dispatch protocol. Reuse latest report refresh after confirmed receipt.
No change to report simulation, layout preferences or other editors.

## Verification

Two new actual synthetic cases GREEN: same-month 503 and held explicit retry,
then month change, exact unsaved fields preserved, zero POST/DB change before
fresh verification and one applied disabled rule. Lost actual successful
response, held unrelated month read, retry remains visible but blocked while
unverified; explicit retry after verification sends identical body, returns
applied, rule document AND modification stamp exactly unchanged, one rule,
no log entries added. No automatic replay, no extra global read while active.
Strict build and six targeted ordinary browser executions green: two new, legacy
threshold validation, custom simulation/draft, normal Avvisi grid/geometry and
ordinary MonthFilter late-read/route history. Access-denial/read-only test cases
not run; no existing test altered. No deployment.
