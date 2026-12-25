#!/usr/bin/env bash
# Only after preparing a fresh synthetic simulator/app with native-compat76 primary.
# No archive, IPA, deploy, publication, auth or test retry in this helper.
# Focused daily nutrition presentation and existing canonical DTO/transport tests; never package.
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
common=(-derivedDataPath daily-consistency-derived -project LifeOSProbe.xcodeproj -scheme LifeOSProbe -destination "platform=iOS Simulator,id=$MAIN_DEVICE" CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-)
# Inventory all canonical test methods and verify the scoped suite was not weakened.
python3 - "$LIFEOS_EXPECTED_TEST_COUNT" "$LIFEOS_TEST_SHARD" "$LIFEOS_SHARD_COUNT" <<'PYTEST'
import re,sys
from pathlib import Path
# Exact selected classes, independently count canonical methods.
selected={
    'NativeDailyNutritionPresentationTests.swift':(4,['NativeDailyNutritionPresentationTests']),
    'NativeCanonicalNutritionTests.swift':(3,['NativeCanonicalNutritionTests','NativeCanonicalNutritionTransportTests'])
}
files={}; classes=set(); count=0
for p in Path('../native-next/Tests').rglob('*.swift'):
    source=p.read_text(encoding='utf-8-sig')
    methods=re.findall(r'^\s*(?:@\w+\s+)?func test\w*\s*\(',source,re.M)
    if not methods:continue
    found=re.findall(r'class\s+(\w+)\s*:\s*XCTestCase',source)
    assert found,p
    count+=len(methods)
    if p.name in selected:
        assert p.name not in files and not classes.intersection(found),p
        files[p.name]=(len(methods),found)
        classes.update(found)
assert count==int(sys.argv[1]),(count,sys.argv[1])
assert files==selected,files
assert sys.argv[2]=='daily-consistency' and sum(item[0] for item in files.values())==int(sys.argv[3])==7
Path('build/native-test-selectors.txt').write_text('\n'.join(sorted(classes))+'\n')
print('Canonical total',count,'targeted files',files,'selected tests expected',sum(item[0] for item in files.values()),flush=True)
PYTEST
if [[ "$phase" == build ]]; then
  [[ ! -e build/DailyConsistencyParity.xcresult && ! -e daily-consistency-derived ]] || { echo 'Refuse stale build/test output'; exit 2; }
  if xcrun simctl get_app_container "$MAIN_DEVICE" com.nas.lifeos.probe data >/dev/null 2>&1; then
    echo 'Refuse reused LifeOS simulator app container'; exit 2
  fi
  xcodebuild -version
  xcodegen --version
  xcrun --sdk iphonesimulator --show-sdk-version
  printf 'Source %s, shard %s\n' "$LIFEOS_TEST_SHA" "$LIFEOS_TEST_SHARD"
  # Keep the full compile log and a step-level timeout separate from the test.
  xcodebuild build-for-testing "${common[@]}" > build/daily-consistency-compile.log 2>&1 || { grep -m 18 'error:' build/daily-consistency-compile.log || tail -n 25 build/daily-consistency-compile.log; exit 1; }
  echo 'BUILD_FOR_TESTING_OK'
  xcrun simctl bootstatus "$MAIN_DEVICE" -b
  xcrun simctl install "$MAIN_DEVICE" daily-consistency-derived/Build/Products/Debug-iphonesimulator/LifeOSProbe.app
  xcrun simctl privacy "$MAIN_DEVICE" revoke location com.nas.lifeos.probe
  exit 0
fi
[[ ! -e build/DailyConsistencyParity.xcresult && -d daily-consistency-derived/Build/Products/Debug-iphonesimulator/LifeOSProbe.app ]] || { echo 'Missing exact build or stale test result'; exit 2; }
selectors=(); while IFS= read -r class; do selectors+=("-only-testing:LifeOSProbeTests/$class"); done < build/native-test-selectors.txt
echo "TEST_SHARD_BEGIN $LIFEOS_TEST_SHARD expected $LIFEOS_SHARD_COUNT"
# Stream progress immediately while preserving the original full log.
# No pipeline swallowing an Xcode nonzero exit; record partial diagnostics when possible.
set +e
xcodebuild test-without-building "${common[@]}" -parallel-testing-enabled NO -test-timeouts-enabled YES -default-test-execution-time-allowance 180 -maximum-test-execution-time-allowance 660   "${selectors[@]}" -resultBundlePath build/DailyConsistencyParity.xcresult 2>&1 | tee build/daily-consistency-test.log
pipeline_status=("${PIPESTATUS[@]}")
status=${pipeline_status[0]}
if [[ "${pipeline_status[1]}" != 0 ]]; then echo "Test log retention failed"; status=1; fi
set -e
if [[ -d build/DailyConsistencyParity.xcresult ]]; then
  xcrun xcresulttool get test-results summary --path build/DailyConsistencyParity.xcresult > build/daily-consistency-summary.json || true
fi
if [[ "$status" != 0 ]]; then
  echo "TEST_SHARD_FAILED $LIFEOS_TEST_SHARD code $status"
  if [[ -s build/daily-consistency-summary.json ]]; then cat build/daily-consistency-summary.json; fi
  exit "$status"
fi
python3 - "$LIFEOS_SHARD_COUNT" "$LIFEOS_TEST_SHARD" <<'PY'
import json,sys
from pathlib import Path
s=json.loads(Path('build/daily-consistency-summary.json').read_text())
counts={k:s[k] for k in ('passedTests','failedTests','skippedTests')}
print('NATIVE_DAILY_CONSISTENCY_SUMMARY',sys.argv[2],counts)
assert counts=={'passedTests':int(sys.argv[1]),'failedTests':0,'skippedTests':0},counts
PY
