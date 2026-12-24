#!/usr/bin/env bash
# Only after preparing a fresh synthetic simulator/app with native-compat76 primary.
# No archive, IPA, deploy, publication, auth or test retry in this helper.
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || { echo 'Xcode requires macOS; no tests running'; exit 2; }
: "${LIFEOS_TEST_SHA:?Pass the explicitly selected source commit}"
: "${MAIN_DEVICE:?Pass the fresh synthetic simulator UUID}"
: "${LIFEOS_NATIVE_TREE:?Pass the reviewed native-next tree hash}"
: "${LIFEOS_EXPECTED_TEST_COUNT:=86}"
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
# Every canonical native XCTestCase with test methods, plus one synthetic diary UI test.
# Freeze the expected count in the workflow; no skipped or missing tests accepted.
python3 - "$LIFEOS_EXPECTED_TEST_COUNT" <<'PYTEST'
import re,sys
from pathlib import Path
classes=set();count=0
for p in Path('../native-next/Tests').rglob('*.swift'):
    source=p.read_text(encoding='utf-8-sig')
    methods=re.findall(r'^\s*(?:@\w+\s+)?func test\w*\s*\(',source,re.M)
    if not methods:continue
    found=re.findall(r'class\s+(\w+)\s*:\s*XCTestCase',source)
    assert found,p
    classes.update(found);count+=len(methods)
assert count+1==int(sys.argv[1]),(count,sys.argv[1])
Path('build/native-test-selectors.txt').write_text('\n'.join(sorted(classes))+'\n')
print('Canonical test classes',len(classes),'unit tests expected',count)
PYTEST
# Keep the selector array nonempty even in UI mode: macOS ships Bash 3.2,
# which treats empty arrays as unbound under set -u.
selectors=("-only-testing:LifeOSProbeUITests/NativeNutritionHistoryUITests/testWorkerCapsulesShowInSupplementsAndUpdateBothGoals")
expected_run_count="$LIFEOS_EXPECTED_TEST_COUNT"
case "${LIFEOS_TEST_MODE:-full}" in
  full) while IFS= read -r class; do selectors+=("-only-testing:LifeOSProbeTests/$class"); done < build/native-test-selectors.txt ;;
  ui) # 474 canonical unit methods all passed on this identical native tree in run 51649433822.
      # Isolate simulator UI infrastructure; still verify the complete canonical test count above.
      expected_run_count=1; echo 'ISOLATED_UI_MODE: exact tree; no native source/fixture/assertion changes' ;;
  *) echo 'Unknown test mode'; exit 2 ;;
esac
xcodebuild test-without-building "${common[@]}" -parallel-testing-enabled NO -test-timeouts-enabled YES -default-test-execution-time-allowance 180 -maximum-test-execution-time-allowance 660 \
  "${selectors[@]}" \
  -resultBundlePath build/DiaryParity.xcresult > build/diary-parity-test.log 2>&1 || {
  # Preserve every failing assertion (rather than the last 55 passing/failing lines).
  grep -Ei 'error|fail|timed out|test runner|authorization|unable|did not|Executed .* tests' build/diary-parity-test.log | tail -n 150 || true
  tail -n 80 build/diary-parity-test.log
  if [[ -d build/DiaryParity.xcresult ]]; then
    xcrun xcresulttool get test-results summary --path build/DiaryParity.xcresult | python3 -c 'import json,sys;s=json.load(sys.stdin);print("FAILED_DIARY_PARITY_SUMMARY",{k:s.get(k) for k in ("passedTests","failedTests","skippedTests","testFailures","issues")})' || true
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
print('DIARY_PARITY_SUMMARY',counts)
assert counts=={'passedTests':int(sys.argv[1]),'failedTests':0,'skippedTests':0},counts
PY
