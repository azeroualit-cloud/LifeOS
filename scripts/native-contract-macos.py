"""Offline simulator-only checks for the reviewed native source. Never dispatches a workflow."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
TREE = "5009b6b633183ca045bd37c1692736b5f3e6baa4"
BASE = "b09762b88e4dc017d2c89fa7582ac38daf1fddf5aa0dd12fed94d73f6099ef03"
UNIT = ["NativeCorrectionContractTests", "NativeFundingDraftTests", "NativeScopedTransportTests",
        "NativeFlexibleHabitTests", "NativeNutritionStatsTests", "NativePlanPaymentSenderTests",
        "NativeContinuityTests", "NativeMealImportTests",
        "NativeStoreTests/testNativeSignInReceivesSecureCookieWithoutLoadingWebPage",
        "NativeStoreTests/testAutomaticAuthenticationFailureKeepsCacheAndQueueWithoutModalError",
        "NativeStoreTests/testExpiredSessionAsksForSignInAndKeepsQueue"]
UI = ["NativeInterfaceTests/testNewPlanOffersFourKindsAndFundCanHaveAnEnd",
      "NativeNutritionQuickUITests/testFutureWeekCarriesRomeDayIntoManualEntry",
      "NativeNutritionQuickUITests/testBackgroundPreservesManualDraft",
      "NativeNutritionQuickUITests/testMealJSONPreviewFromHealth"]


def require(condition, detail):
    if not condition:
        raise SystemExit(detail)


def output(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True, encoding="utf-8").strip()


def preflight():
    for ref in (SOURCE,):
        require(output("git", "rev-parse", ref + ":native-next") == TREE, "Unexpected native tree " + ref)
    require(not output("git", "status", "--porcelain", "--", "native-next"), "Uncommitted native files")
    project = (ROOT / "native-next/project.yml").read_text(encoding="utf-8")
    require("targets: [LifeOSProbeTests, LifeOSProbeUITests]" in project, "Scheme changed")
    selected = []
    for folder, targets in (("Tests", UNIT), ("UITests", UI)):
        sources = [p.read_text(encoding="utf-8") for p in (ROOT / "native-next" / folder).glob("*.swift")]
        for target in targets:
            suite, _, method = target.partition("/")
            files = [s for s in sources if re.search(r"\bclass\s+" + suite + r"\s*:\s*XCTestCase", s)]
            require(len(files) == 1 and (not method or "func " + method + "(" in files[0]), "Test not found " + target)
            methods = [method] if method else []
            if not method:
                for source in sources:
                    blocks = re.findall(r"(?:class|extension)\s+" + suite + r"\b[^\n]*\{(.*?)\n\}", source, re.S)
                    for block in blocks:
                        methods.extend(re.findall(r"\bfunc (test\w+)\(", block))
            require(methods, "No test methods in " + suite)
            selected.extend("LifeOSProbe" + folder + "/" + suite + "/" + name for name in methods)
    require(len(set(selected)) == len(selected) == 39, "Unexpected test inventory")
    action = (ROOT / ".github/actions/native-compat76/action.yml").read_text(encoding="utf-8")
    require(BASE in action, "Baseline digest changed")
    print("Source", SOURCE, "tree", TREE, "unit suites", len(UNIT), "UI methods", len(UI))
    print("Selected methods", len(selected))
    return selected


def extract(archive, target):
    with zipfile.ZipFile(archive) as source:
        for name in source.namelist():
            path = PurePosixPath(name)
            require(not path.is_absolute() and ".." not in path.parts, "Invalid archive path")
        source.extractall(target)


def run(archive, selected):
    require(hashlib.sha256(archive.read_bytes()).hexdigest() == BASE, "Wrong baseline SHA-256")
    require(sys.platform == "darwin", "Requires macOS")
    require(shutil.which("xcodegen"), "Requires preinstalled XcodeGen")
    sdk = output("xcrun", "--sdk", "iphoneos", "--show-sdk-version")
    require(re.match(r"^(26\.|27\.0(?:\.|$))", sdk), "Use compatible Xcode SDK 26.x or 27.0")
    device = "com.apple.CoreSimulator.SimDeviceType.iPhone-15-Pro"
    runtimes = json.loads(output("xcrun", "simctl", "list", "runtimes", "-j"))["runtimes"]
    choices = [r for r in runtimes if r.get("isAvailable") and ".iOS-" in r["identifier"]
               and any(d["identifier"] == device for d in r.get("supportedDeviceTypes", []))]
    require(choices, "Install a compatible simulator runtime first")
    runtime = max(choices, key=lambda r: tuple(map(int, r["version"].split("."))))
    results = Path(tempfile.mkdtemp(prefix="lifeos-results-"))
    print("Test evidence", results, flush=True)
    with tempfile.TemporaryDirectory(prefix="lifeos-sim-") as work:
        root = Path(work)
        app = root / "app"
        extract(archive, app)
        overlay = root / "source.zip"
        subprocess.run(["git", "archive", "--format=zip", "-o", str(overlay), SOURCE,
                        "native-next", "scripts/sign-simulator-session76.py"], cwd=ROOT, check=True)
        extract(overlay, root)
        shutil.copytree(root / "native-next", app, dirs_exist_ok=True)
        def local(*args):
            subprocess.run(args, cwd=app, check=True)
        local(sys.executable, "scripts/check-design-system.py")
        signer = root / "scripts/sign-simulator-session76.py"
        signer.write_text(signer.read_text().replace('Path("/tmp/lifeos76-simulator.entitlements")',
                          'Path.cwd() / "simulator.entitlements"'))
        local(sys.executable, str(signer))
        local("xcodegen", "generate")
        udid = output("xcrun", "simctl", "create", "LifeOS contract " + SOURCE[:8], device, runtime["identifier"])
        require(re.fullmatch(r"[a-fA-F0-9-]{36}", udid), "Invalid simulator identifier")
        try:
            local("xcrun", "simctl", "boot", udid)
            local("xcrun", "simctl", "bootstatus", udid, "-b")
            flags = ["-project", "LifeOSProbe.xcodeproj", "-scheme", "LifeOSProbe", "-configuration", "Debug",
                     "-destination", "platform=iOS Simulator,id=" + udid, "-derivedDataPath", str(root / "DerivedData"),
                     "-disableAutomaticPackageResolution", "-skipPackageUpdates",
                     "CODE_SIGNING_ALLOWED=YES", "CODE_SIGN_IDENTITY=-"]
            local("xcodebuild", "build-for-testing", *flags, "-resultBundlePath", str(results / "Build.xcresult"))
            selection = ["-only-testing:" + target for target in selected]
            bundle = results / "Contract.xcresult"
            local("xcodebuild", "test-without-building", *flags, "-parallel-testing-enabled", "NO",
                  "-resultBundlePath", str(bundle), *selection)
            summary = output("xcrun", "xcresulttool", "get", "test-results", "summary", "--path", str(bundle))
            (results / "summary.json").write_text(summary)
            report = json.loads(summary)
            require(report.get("failedTests") == 0 and report.get("skippedTests") == 0
                    and report.get("passedTests", 0) == len(selected) and report.get("totalTestCount") == len(selected), "Incomplete test run")
        finally:
            subprocess.run(["xcrun", "simctl", "shutdown", udid], check=False)
            local("xcrun", "simctl", "delete", udid)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--future-only", action="store_true", help="Resume the interrupted future diary UI test")
    group.add_argument("--continuity", action="store_true", help="Session, privacy, estimates and impact")
    group.add_argument("--meal-impact", action="store_true", help="Whole meal JSON and budget category detail")
    parser.add_argument("--baseline", type=Path, help="Local verified ZIP, required only to execute on a Mac")
    options = parser.parse_args()
    selected = preflight()
    if options.meal_impact:
        selected = [test for test in selected if test.split("/")[1] == "NativeMealImportTests"
                    or test.split("/")[-1] in {"testImpactChecksPeriodAndMissingHistory",
                                             "testImpactRequiresVerifiedScopeAndSession",
                                             "testLegacyEstimatedMealRoundTrip", "testMealJSONPreviewFromHealth"}]
        require(len(selected) == 7, "Unexpected meal and budget inventory")
        print("Meal and impact", *selected)
    if options.continuity:
        selected = [test for test in selected if test.split("/")[1] in
                    {"NativeContinuityTests", "NativeStoreTests", "NativeScopedTransportTests"}
                    or test.endswith("/" + UI[2])]
        require(len(selected) == 9, "Unexpected continuity inventory")
        print("Continuity", *selected)
    if options.future_only:
        selected = [test for test in selected if test.endswith("/" + UI[1])]
        require(len(selected) == 1, "Missing future diary UI test")
        print("Running only", selected[0])
    if options.baseline:
        run(options.baseline.resolve(strict=True), selected)
    else:
        print("Static preflight only. No build or test executed.")
