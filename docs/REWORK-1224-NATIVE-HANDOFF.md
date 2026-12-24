# iPhone handoff: LifeOS rework v2
Scope: native-next IPA112 source 789ba9d / tree 268b33ae. Keep SwiftUI.
Web candidate on dot/lifeos-rework-1224. No native files modified by this handoff. Do not mix the user's existing Codex worktree with Dot's branch.

## First fix, not a cosmetic rewrite
1. Add typed versioned transport for GET/POST /api/v2, cookie and Origin; scope token from read sent as X-LifeOS-Scope on writes. Explicitly reject unexpected DTO/unknown fields that affect meaning; preserve optional unavailable values. Do not map null to zero.
2. Durable command journal: operation + dataset identity + stable requestId + exact source token + serialized argument bytes; stage before local change; replay exact bytes after unknown result; receipt confirms; conflict preserves draft, reloads authoritative server and asks resolution, never silently retries with updated token.
3. Migrate unsafe old writers first (catalog/food, stacks, goals, categories, revisions, routine, Bloom, financial delete). No clock-based whole-document override.
4. Only then split large source files by responsibilities. Metadata in API DTO must not duplicate business math across web/native. UI remains native; use shared NativeDesign.

## Cross-client contract checkpoints
| Area | Source and operation to adopt | Required proof |
|---|---|---|
| Finance categories | GET /api/v2/finance/catalog and /movements; IDs, group, archived, legacy key; /movements/classify command requestId, row, expectedRevision, expectedToken, categoryId | Rename Benzina to Carburante while historical movement retains raw name and amount. Archived/custom stay visible in history. |
| Finance writes/plans | /movements/create, /movements/edit, /movements/destination, /expense-routing, /plans; quote, cent amount, current token, receipt | Same request twice yields one ledger movement and same balance, no double payment on partial failure, old unknown receipt is unresolved. |
| Nutrition | GET /nutrition/day, /foods, /goals; canonical day Rome, id/token, kind, quantity/unit, all 30 micro and goals. POST /nutrition/day type create/rescale/edit_manual/delete, foodToken/expectedToken + requestId | 2 capsules Mg70/K210 on same day, 3 capsules Mg105/K315, unchanged row ID, percentages same in web/app. No HealthKit duplication. |
| Nutrition catalog | /nutrition/foods create/edit/delete with expectedToken and requestId, not legacy positional saveFood | HTTP409 keeps local draft; an old 503 from missing revision is NOT success. Keep tombstone and avoid resurrection. |
| Stack | /nutrition/stacks and /stacks/record with exact stack token and every food token | Record all items as one transaction, one receipt; no missing supplement silently skipped. |
| TDEE | /health/tdee shared criteria token and observed HealthKit data; replace device-only criteria carefully | Same sample dates and criteria; unknown when missing, no invented estimated value. |
| Calendar / tasks / routine | /activities, /personal-events, /habits; existing identity, recurrence/date and revisioned commands | Native first meeting form as simple as web, same event ID on conversion, Italy DST, pending conflict kept. |
| Bloom | /bloom, /bloom/item, /bloom/collection and guarded import; body and notes separate; local files remain local | Long note and Markdown, stale edits remain draft, no merge or lost attachments, no zero-byte fake file claim. |
| Alerts | /alerts/settings and /alerts/drafts/evaluate; categorical ID, observation/date coverage; no dispatch until approved and tested | Benzina 210/225 then 220 not anomaly; 300 anomaly; missing month not zero; AND/OR/IF unknown; mark only delivered rows received. |

Paths beginning with slash after domain are under /api/v2. Exact commands live in web-next/src/features/<domain>/*api.ts and backend domain controller; do not infer missing payloads from this table.

## File split responsibilities (target 200–350 lines; review >500)
- NativeStore.swift 1118: transport / auth-session, synchronization and refresh, archive persistence, command queue/recovery and thin ObservableObject facade. Keep MainActor state changes isolated.
- CalendarScreen.swift 1034: month grid, day agenda, shift controls, editor, privacy gate. Shared recurrence logic separate from view.
- NativeNutritionStats.swift 782: DTO observation period, summary functions, selector/metric views, chart.
- FinanceScreen.swift 752: ledger list, editor and validation, overview/quote routes; pure financial rules out of views.
- NativePlansViews.swift 740: plan list/detail, editor, quote/payment and pending receipt state.
- NativeWrappedView.swift 687: typed report data + chart/sections; navigation separately.
- NativeMicronutrients.swift 644: wire identifiers/default fallback, canonical value/ref goal display; list / detail UI apart. No parallel aggregate for authoritative server values.
- NativeHealthSummary.swift 622: data projection + native UI.
- NativeStats100Screen.swift 603: health metric selection, chart, summary; no cross-domain writes from view.
- NativeFoodPicker.swift 602: catalog lookup/pagination, serving editor, logging command; typed contract.
- TasksScreen.swift 589: task sections, categories, swipe/drag, routine controls; shared action commands.
- NativeFoodDiarySync.swift 568: durable journal, conflict/merge, mirror HealthKit and DTO transport separately.
- NativeAlerts109.swift 551: rules/doc adapter, evaluator observes backend coverage, notification delivery/dedup, views.
- NativeFinance93.swift 546: typed finance contracts/projection separate from view.
- NativePersonal100.swift 537: private event DTO, privacy, editor/people/types, preserve custom fields.
- NativeBloomScreen.swift 504: list/detail/category controls plus navigation guard and reusable editor.

Do not auto-split by line count; every module has one reason to change. Native tests on exact tree need Xcode. Device-specific checks require physical iPhone and HealthKit. Never point test app at lifeos-native-test until separate D1 verified.

## Acceptance
Cross-client same synthetic DB for all changed writes and reads. Locked fixtures remain; red first, no assertion weakening. 65 recognized legacy names are lower bound only, not payload compatibility. Run Xcode on exact new commit, then physical iPhone against isolated staging. No IPA build or deployment until explicitly authorized. Previous 126 Xcode tests apply to IPA112 tree only, not this new backend.
