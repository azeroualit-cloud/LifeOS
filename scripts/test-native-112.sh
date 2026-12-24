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
# One compilation, release 112 nutrition, offline, finance and UI checks.
xcodebuild test-without-building "${common[@]}" -parallel-testing-enabled NO -test-timeouts-enabled YES -default-test-execution-time-allowance 180 -maximum-test-execution-time-allowance 660 \
  -only-testing:LifeOSProbeTests/NativeFoodDiarySyncTests \
  -only-testing:LifeOSProbeTests/NativeNutritionEntryTests \
  -only-testing:LifeOSProbeTests/NativeNutritionGoalsTests \
  -only-testing:LifeOSProbeTests/NativeNutritionStatsTests \
  -only-testing:LifeOSProbeTests/NativeNutritionStoreTests \
  -only-testing:LifeOSProbeTests/NativeNutritionHealthKitTests \
  -only-testing:LifeOSProbeTests/NativeNutritionHistoryTests \
  -only-testing:LifeOSProbeTests/NativeSupplementStackTests \
  -only-testing:LifeOSProbeUITests/NativeNutritionHistoryUITests/testWorkerCapsulesShowInSupplementsAndUpdateBothGoals \
  -only-testing:LifeOSProbeTests/NativeOffline109Tests \
  -only-testing:LifeOSProbeTests/NativeCategoryCatalogTests \
  -only-testing:LifeOSProbeTests/NativeAlerts109Tests \
  -only-testing:LifeOSProbeTests/NativeFinanceCategoriesTests \
  -only-testing:LifeOSProbeUITests/NativeNutritionHistoryUITests/testCopyYesterdayRequiresConfirmationAndCanBeCancelled \
  -only-testing:LifeOSProbeUITests/NativeNutritionHistoryUITests/testDiaryRowEditsQuantityWithoutDeleting \
  -only-testing:LifeOSProbeUITests/NativeNutritionHistoryUITests/testSelectedDayPreviewDeleteAndGroupedHistoryPreserveOtherDays \
  -only-testing:LifeOSProbeUITests/NativeInterfaceTests/testReducedMotionKeepsChecklistAndFinanceActionsFunctional \
  -only-testing:LifeOSProbeUITests/NativeInterfaceTests/testCalendarTodayRestoresMonthAndSelection \
  -only-testing:LifeOSProbeUITests/Dashboard110UITests \
  -only-testing:LifeOSProbeUITests/NativeInterfaceTests/testSharedRowsAndCategoryChoicesKeepAccessibleTargets \
  -only-testing:LifeOSProbeTests/NativeFoodQuickAddTests \
  -resultBundlePath build/DiaryParity.xcresult > build/diary-parity-test.log 2>&1 || { grep -E 'error:|Test Case .* failed|timed out' build/diary-parity-test.log | tail -n 55 || tail -n 25 build/diary-parity-test.log; exit 1; }
xcrun xcresulttool get test-results summary --path build/DiaryParity.xcresult > build/diary-parity-summary.json
python3 - "$LIFEOS_EXPECTED_TEST_COUNT" <<'PY'
import json,sys
from pathlib import Path
s=json.loads(Path('build/diary-parity-summary.json').read_text())
counts={k:s[k] for k in ('passedTests','failedTests','skippedTests')}
print('DIARY_PARITY_SUMMARY',counts)
assert counts=={'passedTests':int(sys.argv[1]),'failedTests':0,'skippedTests':0},counts
PY
