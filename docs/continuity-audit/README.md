# Reproduce offline
- Run the retry regression with Node 24, passing LIFEOS_NATIVE_111 as the directory of the tagged native sources if your checkout differs. This anchors the state-machine tests to the tagged code and is not an iOS build.
- Supply exact pre-polish and currently audited web HTML files to tests/supplement-payload.cjs as the first two arguments and a new output JSON path as the third. The JSON is synthetic fixture data, not a production export.
- Supply that synthetic JSON and a new output path to tests/worker-cursor.mjs; it uses only an in-memory SQLite fixture. Execute the test inside this repository.
- Apply diary-date-guard.py to the exact audited shell only, supplying source and output paths; run tests/diary-date.test.cjs with the before and after paths. This candidate is not deployed.
- native-food-diary-retry.patch is a reviewable Swift patch against the tagged build. Check applicability with git apply --check; an iOS/HealthKit test is still required. No fixtures or audited source from the live service belong in Git.

For the compiled comparison, run bash tests/native-decoder.sh /path/to/build-111/native-next/Sources /path/to/synthetic-worker-cases.json. It asserts the tagged Foundation mapper/sync bug and checks the review patch with a stand-in store, not actual HealthKit.

For the browser reproduction, install Playwright with Chromium, run the transform above and then:
```sh
node docs/continuity-audit/tests/diary-date-browser.cjs "$AUDITED_HTML" "$CANDIDATE_HTML"
```
An alternate Playwright module path or Chromium binary can be passed via `PLAYWRIGHT_MODULE` and `CHROMIUM`. The app uses synthetic rows and the test blocks network requests to real services.
