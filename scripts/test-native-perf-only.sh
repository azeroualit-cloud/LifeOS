#!/usr/bin/env bash
# Only after preparing a fresh synthetic simulator/app with native-compat76 primary.
# No archive, IPA, deploy, publication, auth or test retry in this helper.
# Isolated exact retry of unchanged performance benchmark after watchdog timeout; never package.
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || { echo 'Xcode requires macOS; no tests running'; exit 2; }
: "${LIFEOS_TEST_SHA:?Pass the explicitly selected source commit}"
: "${MAIN_DEVICE:?Pass the fresh synthetic simulator UUID}"
: "${LIFEOS_NATIVE_TREE:?Pass the reviewed native-next tree hash}"
: "${LIFEOS_EXPECTED_TEST_COUNT:?Pass the exact inventory}"
: "${LIFEOS_TEST_SHARD:?Pass the selected shard}"
: "${LIFEOS_SHARD_COUNT:?Pass the expected shard count}"
phase="${1:?Pass build or test}"
[[ "$phase" == build || "$phase" == test ]]
[[ "$MAIN_DEVICE" =~ ^[0-9A-Fa-f-]{36}$ && "$LIFEOS_EXPECTED_TEST_COUNT" =~ ^[1-9][0-9]*$ ]]
root=$(git rev-parse --show-toplevel)
[[ "$(git -C "$root" rev-parse HEAD)" == "$LIFEOS_TEST_SHA" ]]
[[ "$(git -C "$root" rev-parse HEAD:native-next)" == "$LIFEOS_NATIVE_TREE" ]]
git -C "$root" diff --quiet && git -C "$root" diff --cached --quiet || { echo 'Tracked source differs from selected SHA'; exit 2; }
cd "$root"
[[ -f app/LifeOSProbe.xcodeproj/project.pbxproj ]]
# Prove the generated app contains this checkout, not a stale baseline overlay.
python3 - <<'PY'
from pathlib import Path
for folder in ('Sources','Tests','UITests','Shared','Widget','Share','Resources'):
    for path in (Path('native-next')/folder).rglob('*'):
        if path.is_file():
            target=Path('app')/path.relative_to('native-next')
            assert target.is_file() and target.read_bytes()==path.read_bytes(), str(path)
# Existing composite action modifies ONLY a simulator entitlements setting.
source=Path('native-next/project.yml').read_text(encoding='utf-8')
old='        CODE_SIGN_ENTITLEMENTS: LifeOS.entitlements'
assert source.count(old)==1
expected=source.replace(old,old+'\n        "CODE_SIGN_ENTITLEMENTS[sdk=iphonesimulator*]": /tmp/lifeos76-simulator.entitlements')
assert Path('app/project.yml').read_text(encoding='utf-8')==expected, 'Unexpected simulator project overlay'
print('Verified exact native source, fixtures and simulator project overlay')
PY
# Require the fresh device selected by the compatible assembly action.
# Do not install on a previously used app container or physical device.
python3 - "$MAIN_DEVICE" <<'PY'
import json,subprocess,sys
rows=json.loads(subprocess.check_output(['xcrun','simctl','list','devices','-j']))['devices']
found=[d for group in rows.values() for d in group if d['udid']==sys.argv[1]]
assert len(found)==1 and found[0]['name']=='LifeOS 76 primary' and found[0].get('isAvailable'), 'Unexpected simulator'
PY
cd app
mkdir -p build
common=(-derivedDataPath perf-only-derived -project LifeOSProbe.xcodeproj -scheme LifeOSProbe -destination "platform=iOS Simulator,id=$MAIN_DEVICE" CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-)
# Inventory all canonical test methods and verify the scoped suite was not weakened.
python3 - "$LIFEOS_EXPECTED_TEST_COUNT" "$LIFEOS_TEST_SHARD" "$LIFEOS_SHARD_COUNT" <<'PYTEST'
import re,sys
from pathlib import Path
selected={'NativePlanPaymentSenderTests': 5, 'NativePlanPaymentEditorStateTests': 4, 'NativeExpenseRoutingTests': 8, 'NativeExpenseSplitTests': 3, 'NativeUtilityCompetenceTests': 5, 'NativeFinance93Tests': 17, 'NativeFinanceCategoriesTests': 1, 'NativeLedgerProofTests': 2, 'NativeQueueTests': 6, 'NativeStoreTests': 28, 'NativeOffline109Tests': 8, 'NativePerf109Tests': 2, 'NativeCategoryCatalogTests': 6, 'NativeSessionVaultTests': 2, 'Native110Tests': 5, 'NativeInstalmentsTests': 1, 'NativeStats100CanonicalCaloriesTests': 3, 'NativeStats100Tests': 12, 'NativeCanonicalNutritionTests': 2, 'NativeCanonicalNutritionTransportTests': 1, 'NativeNutritionStatsTests': 8, 'NativeNutritionHistoryTests': 3, 'NativeLifeStatsTests': 5, 'NativeWrappedCanonicalNutritionTests': 3, 'NativeWrappedTests': 7, 'NativeConnectedSalaryAllocationTests': 7}
shards={
    'plan-finance': ('NativePlanPaymentSenderTests','NativePlanPaymentEditorStateTests','NativeExpenseRoutingTests','NativeExpenseSplitTests','NativeUtilityCompetenceTests','NativeFinance93Tests','NativeFinanceCategoriesTests','NativeLedgerProofTests','NativeCategoryCatalogTests'),
    'nutrition-wrapped-salary': ('NativeStats100CanonicalCaloriesTests','NativeStats100Tests','NativeCanonicalNutritionTests','NativeCanonicalNutritionTransportTests','NativeNutritionStatsTests','NativeNutritionHistoryTests','NativeLifeStatsTests','NativeWrappedCanonicalNutritionTests','NativeWrappedTests','NativeConnectedSalaryAllocationTests'),
    'state-recovery': ('NativeQueueTests','NativeStoreTests','NativeOffline109Tests','NativePerf109Tests','NativeSessionVaultTests','Native110Tests','NativeInstalmentsTests')
}
expected_sizes={'plan-finance':51,'nutrition-wrapped-salary':51,'state-recovery':52}
all_classes=[name for group in shards.values() for name in group]
assert len(all_classes)==len(set(all_classes)) and set(all_classes)==set(selected)
assert {shard:sum(selected[name] for name in group) for shard,group in shards.items()}==expected_sizes
assert sum(expected_sizes.values())==154
assert sys.argv[2]=='perf-only' and int(sys.argv[3])==1
classes={}; count=0
for p in Path('../native-next/Tests').rglob('*.swift'):
    source=p.read_text(encoding='utf-8-sig')
    methods=re.findall(r'^\s*(?:@\w+\s+)?func test\w*\s*\(',source,re.M)
    if not methods:continue
    found=re.findall(r'class\s+(\w+)\s*:\s*XCTestCase',source)
    assert found,p
    count+=len(methods)
    # The one prior canonical nutrition test file has two XCTestCase declarations.
    # Preserve exact counts per class, with no omitted sibling class.
    if p.name=='NativeCanonicalNutritionTests.swift':
        assert found==['NativeCanonicalNutritionTests','NativeCanonicalNutritionTransportTests'],p
        sections=re.split(r'class\s+(\w+)\s*:\s*XCTestCase',source)
        for name,body in zip(sections[1::2],sections[2::2]):
            assert name not in classes,p
            classes[name]=len(re.findall(r'^\s*(?:@\w+\s+)?func test\w*\s*\(',body,re.M))
        assert sum(classes[k] for k in found)==len(methods),p
    else:
        for name in found:
            if name in selected:
                assert len(found)==1 and name not in classes,p
                classes[name]=len(methods)
assert count==int(sys.argv[1]),(count,sys.argv[1])
assert classes==selected,classes
benchmark=list(Path('../native-next/Tests').rglob('NativePerf109Tests.swift'))
assert len(benchmark)==1 and classes['NativePerf109Tests']==2
assert re.findall(r'^\s*func (testPerf109Timings)\s*\(',benchmark[0].read_text(encoding='utf-8-sig'),re.M)==['testPerf109Timings']
Path('build/native-test-selectors.txt').write_text('NativePerf109Tests/testPerf109Timings\n')
print('Canonical total',count,'prior selected inventory',sum(classes.values()),'sole watchdog retry NativePerf109Tests/testPerf109Timings',flush=True)
PYTEST
if [[ "$phase" == build ]]; then
  [[ ! -e build/PerfOnlyParity.xcresult && ! -e perf-only-derived ]] || { echo 'Refuse stale build/test output'; exit 2; }
  if xcrun simctl get_app_container "$MAIN_DEVICE" com.nas.lifeos.probe data >/dev/null 2>&1; then
    echo 'Refuse reused LifeOS simulator app container'; exit 2
  fi
  xcodebuild -version
  xcodegen --version
  xcrun --sdk iphonesimulator --show-sdk-version
  printf 'Source %s, shard %s\n' "$LIFEOS_TEST_SHA" "$LIFEOS_TEST_SHARD"
  # Keep the full compile log and a step-level timeout separate from the test.
  xcodebuild build-for-testing "${common[@]}" > build/perf-only-compile.log 2>&1 || { grep -m 18 'error:' build/perf-only-compile.log || tail -n 25 build/perf-only-compile.log; exit 1; }
  echo 'BUILD_FOR_TESTING_OK'
  xcrun simctl bootstatus "$MAIN_DEVICE" -b
  xcrun simctl install "$MAIN_DEVICE" perf-only-derived/Build/Products/Debug-iphonesimulator/LifeOSProbe.app
  xcrun simctl privacy "$MAIN_DEVICE" revoke location com.nas.lifeos.probe
  exit 0
fi
[[ ! -e build/PerfOnlyParity.xcresult && -d perf-only-derived/Build/Products/Debug-iphonesimulator/LifeOSProbe.app ]] || { echo 'Missing exact build or stale test result'; exit 2; }
selectors=(); while IFS= read -r class; do selectors+=("-only-testing:LifeOSProbeTests/$class"); done < build/native-test-selectors.txt
echo "TEST_SHARD_BEGIN $LIFEOS_TEST_SHARD expected $LIFEOS_SHARD_COUNT"
# Stream progress immediately while preserving the original full log.
# No pipeline swallowing an Xcode nonzero exit; record partial diagnostics when possible.
set +e
xcodebuild test-without-building "${common[@]}" -parallel-testing-enabled NO -test-timeouts-enabled YES -default-test-execution-time-allowance 360 -maximum-test-execution-time-allowance 660   "${selectors[@]}" -resultBundlePath build/PerfOnlyParity.xcresult 2>&1 | tee build/perf-only-test.log
pipeline_status=("${PIPESTATUS[@]}")
status=${pipeline_status[0]}
if [[ "${pipeline_status[1]}" != 0 ]]; then echo "Test log retention failed"; status=1; fi
set -e
if [[ -d build/PerfOnlyParity.xcresult ]]; then
  xcrun xcresulttool get test-results summary --path build/PerfOnlyParity.xcresult > build/perf-only-summary.json || true
fi
if [[ "$status" != 0 ]]; then
  echo "TEST_SHARD_FAILED $LIFEOS_TEST_SHARD code $status"
  if [[ -s build/perf-only-summary.json ]]; then cat build/perf-only-summary.json; fi
  exit "$status"
fi
python3 - "$LIFEOS_SHARD_COUNT" "$LIFEOS_TEST_SHARD" <<'PY'
import json,sys
from pathlib import Path
s=json.loads(Path('build/perf-only-summary.json').read_text())
counts={k:s[k] for k in ('passedTests','failedTests','skippedTests')}
print('NATIVE_PERF_ONLY_SUMMARY',sys.argv[2],counts)
assert counts=={'passedTests':int(sys.argv[1]),'failedTests':0,'skippedTests':0},counts
PY
