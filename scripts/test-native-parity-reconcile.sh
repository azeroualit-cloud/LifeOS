#!/usr/bin/env bash
# Only after preparing a fresh synthetic simulator/app with native-compat76 primary.
# No archive, IPA, deploy, publication, auth or test retry in this helper.
# Focused exact recurring cancellation, canonical nutrition, finance and stable-category suites only.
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
common=(-derivedDataPath parity-reconcile-derived -project LifeOSProbe.xcodeproj -scheme LifeOSProbe -destination "platform=iOS Simulator,id=$MAIN_DEVICE" CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-)
# Inventory all canonical test methods and verify the scoped suite was not weakened.
python3 - "$LIFEOS_EXPECTED_TEST_COUNT" "$LIFEOS_TEST_SHARD" "$LIFEOS_SHARD_COUNT" <<'PYTEST'
import re,sys
from pathlib import Path
# Pin every method selection; reject missing/renamed/duplicate methods and any drift in full source inventory.
expected={'NativeCanonicalNutritionTests': ['testCanonicalDayCountsFutureMealsAndDoesNotAddHealthMirror',
                                   'testMissingAndZeroAreDistinctAndInvalidNumbersRejected'],
 'NativeCanonicalNutritionTransportTests': ['testReadsAuthenticatedCanonicalGETAndRejectsMismatchedDayOrMissingSharedSource'],
 'NativeCategoryCatalogTests': ['testSameCatalogIncludesRecurringAndDetailedCategories',
                                'testOutdatedPlansServerExplainsRequiredUpdate',
                                'testUnknownNamesDoNotAcquireAMeaningFromSubstrings',
                                'testPresentationRecognizesAccentsCaseAndWordSeparators',
                                'testSpecificExpenseMeaningPrecedesBroadWords',
                                'testPickerKeepsCustomCategoriesWithoutDuplicatingKnownValues'],
 'NativeCategoryReportV2Tests': ['testCanonicalReportConsumesServerAveragesAndStableIds'],
 'NativeConnectedSalaryAllocationTests': ['testExactPositivePartitionUsesDynamicGroupsAndNeverRescales',
                                          'testSignedRefundAndDeficitRemainVisibleWithoutFakePartition',
                                          'testUnknownSalaryAndMalformedOrOldAllocationNeverUseCategoryTotals',
                                          'testSameNamePlanAndExpenseRetainSeparateExactEntriesAndStableGroup',
                                          'testBudgetHeroSignedRefundShowsCreditAndExactDenominator',
                                          'testBudgetHeroUnknownIncomeDoesNotFabricateRemainingOrDenominator',
                                          'testBudgetHeroDeficitAndZeroKeepExactDenominator'],
 'NativeDailyNutritionPresentationTests': ['testDiaryAdditionInvalidatesImmediatelyAndPreAcknowledgementCannotRestoreOldSnapshot',
                                           'testSameIDStampMacroOrMicroEditsAndDeletionRequireActualRemoteInputs',
                                           'testMissingAndMalformedLegacyProofUnavailableAndLateReadsCannotReviveState',
                                           'testLegacyNumericNutrientsAndRoundedMacroInputsAreCompatibleWithoutInventedRevision'],
 'NativeFinanceCategoriesTests': ['testExpenseTreeAndIncomeFollowTheSite'],
 'NativeFoodDiarySyncTests': ['testSiteMealFromFoodKeepsEpaDhaAndMicronutrients',
                              'testRomeMixedLegacyCapsulesRoundTrip',
                              'testWorkerPartialAndCurrentCapsulesInRomeDiary',
                              'testDiaryRejectsConflictingIdentityAndMalformedDose',
                              'testTomorrowPhoneSaveWaitsForCanonicalAcknowledgementThenMatchesWebOrigin'],
 'NativeLedgerProofTests': ['testNativeProofRequiresExactServerTokenAndCatalogRevision',
                            'testCatalogResolvesTypedAliasesAndDoesNotOfferArchivedCategories'],
 'NativeRecurringAlertParityTests': ['testStartupUsesFreshCatalogWithoutConsultingCache',
                                     'testFetchUsesFreshCatalogEvenWhenNoLocalCachedCatalogIsAvailable',
                                     'testLegacyCacheStaleRevisionTokenAndOfflineAreUnavailable',
                                     'testLegacyLogMigratesToStableIdentityAndOldPendingNoCandidateIsScoped',
                                     'testOnlyConfirmedNoMatchCancelsOwnedStablePendingAndMalformedEvidenceFailsClosed',
                                     'testDraftPreviewNeverPretendsToEvaluateUnsavedThresholds'],
 'NativeWrappedCanonicalNutritionTests': ['testWeeklyConnectedMeanIncludesKnownZeroAndRejectsLegacyDietaryOverride',
                                          'testAnnualExact365DaysIncludesLowAndZeroButNotAbsentOrSupplementNames',
                                          'testExactCoverageRejectsMissingWrongOrOverlappingSnapshotAndLeapYear']}
counts={'NativeCanonicalNutritionTests': 2,
 'NativeCanonicalNutritionTransportTests': 1,
 'NativeCategoryCatalogTests': 6,
 'NativeCategoryReportV2Tests': 1,
 'NativeConnectedSalaryAllocationTests': 7,
 'NativeDailyNutritionPresentationTests': 4,
 'NativeFinanceCategoriesTests': 1,
 'NativeFoodDiarySyncTests': 32,
 'NativeLedgerProofTests': 2,
 'NativeRecurringAlertParityTests': 6,
 'NativeWrappedCanonicalNutritionTests': 3}
classes={}; count=0
for p in Path('../native-next/Tests').rglob('*.swift'):
    source=p.read_text(encoding='utf-8-sig')
    cls=None
    for m in re.finditer(r'class\s+(\w+)\s*:\s*XCTestCase|^\s*(?:@\w+\s+)?func (test\w*)\s*\(',source,re.M):
        if m.group(1):
            cls=m.group(1)
            assert cls not in classes, (p,cls)
            classes[cls]=[]
        else:
            assert cls, p
            count+=1
            classes[cls].append(m.group(2))
assert count==int(sys.argv[1])==512, (count,sys.argv[1])
for cls, methods in expected.items():
    actual=classes.get(cls,[])
    assert len(actual)==counts[cls] and len(set(actual))==len(actual), (cls,actual)
    assert len(set(methods))==len(methods) and set(methods)<=set(actual), (cls,methods)
assert sys.argv[2]=='parity-reconcile' and sum(map(len,expected.values()))==int(sys.argv[3])==38
selectors=[cls+'/'+method for cls,methods in sorted(expected.items()) for method in methods]
Path('build/native-test-selectors.txt').write_text('\n'.join(selectors)+'\n')
print('Canonical total',count,'selected',len(selectors),'methods',selectors,flush=True)
PYTEST
if [[ "$phase" == build ]]; then
  [[ ! -e build/NativeReconciliationParity.xcresult && ! -e parity-reconcile-derived ]] || { echo 'Refuse stale build/test output'; exit 2; }
  if xcrun simctl get_app_container "$MAIN_DEVICE" com.nas.lifeos.probe data >/dev/null 2>&1; then
    echo 'Refuse reused LifeOS simulator app container'; exit 2
  fi
  xcodebuild -version
  xcodegen --version
  xcrun --sdk iphonesimulator --show-sdk-version
  printf 'Source %s, shard %s\n' "$LIFEOS_TEST_SHA" "$LIFEOS_TEST_SHARD"
  # Keep the full compile log and a step-level timeout separate from the test.
  xcodebuild build-for-testing "${common[@]}" > build/parity-reconcile-compile.log 2>&1 || { grep -m 18 'error:' build/parity-reconcile-compile.log || tail -n 25 build/parity-reconcile-compile.log; exit 1; }
  echo 'BUILD_FOR_TESTING_OK'
  xcrun simctl bootstatus "$MAIN_DEVICE" -b
  xcrun simctl install "$MAIN_DEVICE" parity-reconcile-derived/Build/Products/Debug-iphonesimulator/LifeOSProbe.app
  xcrun simctl privacy "$MAIN_DEVICE" revoke location com.nas.lifeos.probe
  exit 0
fi
[[ ! -e build/NativeReconciliationParity.xcresult && -d parity-reconcile-derived/Build/Products/Debug-iphonesimulator/LifeOSProbe.app ]] || { echo 'Missing exact build or stale test result'; exit 2; }
selectors=(); while IFS= read -r class; do selectors+=("-only-testing:LifeOSProbeTests/$class"); done < build/native-test-selectors.txt
echo "TEST_SHARD_BEGIN $LIFEOS_TEST_SHARD expected $LIFEOS_SHARD_COUNT"
# Stream progress immediately while preserving the original full log.
# No pipeline swallowing an Xcode nonzero exit; record partial diagnostics when possible.
set +e
xcodebuild test-without-building "${common[@]}" -parallel-testing-enabled NO -test-timeouts-enabled YES -default-test-execution-time-allowance 180 -maximum-test-execution-time-allowance 660   "${selectors[@]}" -resultBundlePath build/NativeReconciliationParity.xcresult 2>&1 | tee build/parity-reconcile-test.log
pipeline_status=("${PIPESTATUS[@]}")
status=${pipeline_status[0]}
if [[ "${pipeline_status[1]}" != 0 ]]; then echo "Test log retention failed"; status=1; fi
set -e
if [[ -d build/NativeReconciliationParity.xcresult ]]; then
  xcrun xcresulttool get test-results summary --path build/NativeReconciliationParity.xcresult > build/parity-reconcile-summary.json || true
fi
if [[ "$status" != 0 ]]; then
  echo "TEST_SHARD_FAILED $LIFEOS_TEST_SHARD code $status"
  if [[ -s build/parity-reconcile-summary.json ]]; then cat build/parity-reconcile-summary.json; fi
  exit "$status"
fi
python3 - "$LIFEOS_SHARD_COUNT" "$LIFEOS_TEST_SHARD" <<'PY'
import json,sys
from pathlib import Path
s=json.loads(Path('build/parity-reconcile-summary.json').read_text())
counts={k:s[k] for k in ('passedTests','failedTests','skippedTests')}
print('NATIVE_RECONCILIATION_SUMMARY',sys.argv[2],counts)
assert counts=={'passedTests':int(sys.argv[1]),'failedTests':0,'skippedTests':0},counts
PY
