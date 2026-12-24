# LifeOS rework: coordinated release gates

**Status:** isolated candidate only. The current website and current IPA remain operational. No live migration, read-only switch or IPA publication has been authorized while compatibility is unfinished.

## Before scheduling the cutover

- Freeze the exact web bundle and native source tree. Run the complete backend suite, browser suite, real-copy read and historical parity, and Xcode unit/UI suite. A synthetic simulator is not physical iPhone or HealthKit evidence.
- Require real physical-device validation of the compatible client and confirm the installation/release decision with Nas. The old IPA cannot supply a reliable base revision for whole-document writes; a server must not pretend to infer one. Retaining the old gateway as a concurrent writer to the new catalog is not supported.
- Verify the local package with `scripts/verify-rework-package.ps1`; test the packaged Worker with real Workerd and normal/normal origins using separate signed sessions. Keep rollback code and artifacts locally available.
- Verify the existing production Worker versions, shared D1 bindings, authentication and owner identity. No credentials in Git, logs or release configuration exports.

## In the agreed release window only

1. Keep production unchanged until the compatible clients and release window are ready. Quiesce writes on **both** origins only for the coordinated cutover; verify the freeze. Never migrate from a stale export taken while writers continue.
2. Export a fresh private D1 backup and record its hash and Time Travel bookmark. Verify restoration locally. Reconcile category/budget decisions against the fresh snapshot; unknown/ambiguous new identities stop the cutover, not silently mapped.
3. Rehearse all additive migrations on two copies using the exact typed D1 REST statements (including integer casts), verify legacy table fingerprints, foreign keys, integrity, catalog links and financial parity. Compare the package manifest before applying it.
4. Apply the rehearsed, verified migration to the actual bound database only after the cutover guards pass. Read back ledger/schema identities and counts; do not overwrite the database with a cloned snapshot. A partial batch or an unexpected source mismatch stops activation.
5. Activate the exact compatible web and native-gateway versions against that dataset; verify both origins have normal access and the exact installed client has the required capabilities. Inspect signed sessions, release marker, readbacks and safe non-destructive checks. Existing personal history is never modified as a connectivity test.

## Rollback

Before activation, restore prior Worker versions only if no incompatible writes have been admitted and the schema state allows it. After canonical writes occur, never roll the D1 back blindly to an old snapshot or restore the legacy writer: that would discard or bypass new data. Use the verified canonical recovery path; require an explicit decision before any irreversible rollback. Keep the saved backups and exact deployed versions, record the release outcome, and report any outstanding physical gate honestly.
