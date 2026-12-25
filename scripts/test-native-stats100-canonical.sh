#!/usr/bin/env bash
# Only after preparing a fresh synthetic simulator/app with native-compat76 primary.
# No archive, IPA, deploy, publication, auth or test retry in this helper.
# Native Stats100 canonical nutrition: 34 reviewed XCTest methods; never package.
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || { echo 'Xcode requires macOS; no tests running'; exit 2; }
: "${LIFEOS_TEST_SHA:?Pass the explicitly selected source commit}"
: "${MAIN_DEVICE:?Pass the fresh synthetic simulator UUID}"
: "${LIFEOS_NATIVE_TREE:?Pass the reviewed native-next tree hash}"
: "${LIFEOS_EXPECTED_TEST_COUNT:=487}"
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
if xcrun simctl get_app_container "$MAIN_DEVICE" com.nas.lifeos.probe data >/dev/null 2>&1; then
  echo 'Refuse reused LifeOS simulator app container'; exit 2
fi
xcodebuild -version
xcodegen --version
xcrun --sdk iphonesimulator --show-sdk-version
printf 'Source %s\n' "$LIFEOS_TEST_SHA"
cd app
mkdir -p build
[[ ! -e build/DiaryParity.xcresult && ! -e diary-parity-derived ]] || { echo 'Refuse stale build/test output'; exit 2; }
common=(-derivedDataPath diary-parity-derived -project LifeOSProbe.xcodeproj -scheme LifeOSProbe -destination "platform=iOS Simulator,id=$MAIN_DEVICE" CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-)
xcodebuild build-for-testing "${common[@]}" > build/diary-parity-compile.log 2>&1 || { grep -m 18 'error:' build/diary-parity-compile.log || tail -n 25 build/diary-parity-compile.log; exit 1; }
xcrun simctl bootstatus "$MAIN_DEVICE" -b
xcrun simctl install "$MAIN_DEVICE" diary-parity-derived/Build/Products/Debug-iphonesimulator/LifeOSProbe.app
xcrun simctl privacy "$MAIN_DEVICE" revoke location com.nas.lifeos.probe
# Inventory all canonical test methods and verify the scoped suite was not weakened.
python3 - "$LIFEOS_EXPECTED_TEST_COUNT" <<'PYTEST'
import re,sys
from pathlib import Path
selected={
 'NativeStats100CanonicalCaloriesTests.swift':(3,['NativeStats100CanonicalCaloriesTests']),
 'NativeStats100Tests.swift':(12,['NativeStats100Tests']),
 'NativeCanonicalNutritionTests.swift':(3,['NativeCanonicalNutritionTests','NativeCanonicalNutritionTransportTests']),
 'NativeNutritionStatsTests.swift':(8,['NativeNutritionStatsTests']),
 'NativeNutritionHistoryTests.swift':(3,['NativeNutritionHistoryTests']),
 'NativeLifeStatsTests.swift':(5,['NativeLifeStatsTests'])}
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
Path('build/native-test-selectors.txt').write_text('\n'.join(sorted(classes))+'\n')
print('Canonical total',count,'targeted files',files,'targeted unit tests expected',sum(item[0] for item in files.values()))
PYTEST
selectors=(); while IFS= read -r class; do selectors+=("-only-testing:LifeOSProbeTests/$class"); done < build/native-test-selectors.txt
expected_run_count=34
xcodebuild test-without-building "${common[@]}" -parallel-testing-enabled NO -test-timeouts-enabled YES -default-test-execution-time-allowance 180 -maximum-test-execution-time-allowance 660 \
  "${selectors[@]}" \
  -resultBundlePath build/DiaryParity.xcresult > build/diary-parity-test.log 2>&1 || {
  # Preserve every failing assertion (rather than the last 55 passing/failing lines).
  grep -Ei 'error|fail|timed out|test runner|authorization|unable|did not|Executed .* tests' build/diary-parity-test.log | tail -n 150 || true
  tail -n 80 build/diary-parity-test.log
  if [[ -d build/DiaryParity.xcresult ]]; then
    xcrun xcresulttool get test-results summary --path build/DiaryParity.xcresult | python3 -c 'import json,sys;s=json.load(sys.stdin);print("FAILED_STATS100_CANONICAL_SUMMARY",{k:s.get(k) for k in ("passedTests","failedTests","skippedTests","testFailures","issues")})' || true
    xcrun xcresulttool get test-results tests --path build/DiaryParity.xcresult | head -c 15000 || true
  fi
  exit 1
}
xcrun xcresulttool get test-results summary --path build/DiaryParity.xcresult > build/diary-parity-summary.json
python3 - "$expected_run_count" <<'PY'
import json,sys
from pathlib import Path
s=json.loads(Path('build/diary-parity-summary.json').read_text())
counts={k:s[k] for k in ('passedTests','failedTests','skippedTests')}
print('STATS100_CANONICAL_SUMMARY',counts)
assert counts=={'passedTests':int(sys.argv[1]),'failedTests':0,'skippedTests':0},counts
PY
