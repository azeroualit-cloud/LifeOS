# Morning coordinated release — LifeOS 113

## Verified candidate

- Web/runtime source 7acd56b5f05a6a4e2b6e64cca6945b9ce5c8c6d7; worker SHA 575152BC122F93FAC0F233A4B3CA0C5FF4CD1F03AFF585E65F58DF72B1E9BD33. 208 backend, 71 browser, 5 packaged Worker checks passed.
- Native tree 3e51df70d9f0ed3500cfb58f92ac635bd4d03ae3; 474 unit + 1 UI on identical Xcode tree. Device IPA 0.10.50/113 is unsigned, arm64, SHA 1df6a4bd9be8a98cf733b954472ffc82aefe0d3abdcaac760372ba1b91626397, delivered privately.
- No live deployment, no D1 migration, no published IPA release. Physical signing, HealthKit, notifications and startup are not simulator proofs.

## User-facing handoff

1. Before replacing the existing IPA, synchronize pending changes and export a full backup from the app. Keep it private; do not erase or uninstall the old app. Use the same signing method/identity as before, and keep the previous IPA available. If pending changes cannot synchronize, stop and preserve their queue.
2. Agree on a short coordinated maintenance window. For a first physical launch check, disconnect Wi-Fi AND cellular before opening the newly signed IPA. Verify it opens, shows version 0.10.50/build 113, and navigates to Finance/Nutrition without a crash. Do not edit records, reset the archive, switch endpoint, import data, or enable sync while old production is still active. Offline launch is not a full online/HealthKit test.
3. Close the app. After the approved cutover completes and both origins are verified against the migrated dataset, reconnect and verify authentication, synchronized data, and the same category and diary totals as the web. Any HealthKit validation must be explicitly understood as physical testing. On mismatch, preserve drafts and pending journal; do not bulk-import or erase data.

## Server checklist (only with explicit approval)

Use REWORK-CUTOVER.md. Preflight old live deployment identities on both origins, freeze both old writers and any scheduled jobs only in the agreed window, then take a fresh backup and verify a local restore. Re-run additive migration and historical parity on the fresh snapshot before writing. No stale full export may be restored over live data. On activation verify exact candidate, both origin sessions, D1 binding, migration IDs, readbacks and availability; do not invent a test transaction in the user's financial history. If a probe fails before admitting writes, stop and evaluate old-version restoration. After canonical writes occur, rollback must stay canonical (read-only freeze/recovery), never silently restore the old writer or overwrite D1.

The native settings screen supports demo mode with a preserved connection archive, but the normal installed client is configured with the real service. Do not use the former native-test host as isolated staging because it shares production D1. No public staging was requested.
