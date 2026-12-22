# Actual isolated Xcode diary parity result (22 Dec 2026)

**PASS — 86 passed, 0 failed, 0 skipped.** GitHub Actions run [51171266858](https://github.com/azeroualit-cloud/LifeOS/actions/runs/51171266858), sole job [158041436754](https://github.com/azeroualit-cloud/LifeOS/actions/runs/51171266858/job/158041436754): final run and job both `completed / success`. The single explicitly approved push created the public test-only branch `dot/diary-xcode-test-1222` at `304dd0c911b0a3be3c08661c63af188069160f37`; remote branch resolved exactly to that commit, one push run only, no dispatch/rerun. No main changes, release, IPA, deployment or actual user diary data.

Test commit native tree `8766af304b040f5c2ec2c808021fffb1d45c7139` matches exactly `b2f3272d128b4cefecb759589b59e884b89d4e9f:native-next` (local git tree comparison). Public test branch contained exactly the reviewed 24 paths from already-remote historical base `d39a925defc8c2cc3afd1ca2c27fbebcf7cc2321`. One job and no artifact upload. The result is for this native source tree, not arbitrary future native changes or a production release.

Actual decoded job log excerpts (UTC):

```text
2026-12-22T21:21:29.0334690Z COMPAT_TEST_DEVICE com.apple.CoreSimulator.SimDeviceType.iPhone-15-Pro RUNTIME 26.2
2026-12-22T21:21:32.3450310Z Verified exact native source, fixtures and simulator project overlay
2026-12-22T21:26:43.6440410Z Xcode 26.3
2026-12-22T21:26:44.0461310Z Build version 17C529
2026-12-22T21:27:58.6372910Z Source 304dd0c911b0a3be3c08661c63af188069160f37
2026-12-22T21:48:21.2268630Z DIARY_PARITY_SUMMARY {'passedTests': 86, 'failedTests': 0, 'skippedTests': 0}
```

All recorded steps (setup, checkout, pinned native-compat76 assembly, test-only step, post-checkout, complete job) succeeded. The script compiled once, then selected eight unit test classes (85 test methods) and one exact `NativeNutritionHistoryUITests/testWorkerCapsulesShowInSupplementsAndUpdateBothGoals` selector; the actual `xcresulttool` final assertion checked 86 passes and no failures/skips. Full per-test names are not printed in the successful job log; selection/count are established by the reviewed script and the exact summary. No failure diagnosis or rerun is needed for this tree.

**Still open:** physical iPhone, actual Apple Health permissions/samples and real-account sync, live Worker/route/D1 semantics (including missing-only receipts / RETURNING), durable account-scoped attempt journal and cursor protocol. The runner is synthetic, not a production end-to-end verification or authorization to deploy, test a new SHA, package or release. Compare `native-next` tree hash before claiming this test applies to a later integrated commit.
