#!/usr/bin/env bash
set -euo pipefail
src="${1:?Pass path to build-111 Sources}"
fixture="${2:?Pass path to synthetic Worker cases}"
root="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
mkdir -p "$out/native-next/Sources"
cp "$src/NativeFoodDiarySync.swift" "$out/native-next/Sources/"
python3 - "$src" "$out" <<'PY'
import pathlib,sys
src,out=map(pathlib.Path,sys.argv[1:])
def read(f): return (src/(f+'.swift')).read_text()
parts=[read('NativeModels').split('struct DisplayRecord:',1)[0]]
parts.append('struct NativeNutrientAmount:'+read('NativeMicronutrients').split('struct NativeNutrientAmount:',1)[1].split('enum NativeTrackedNutrient:',1)[0])
parts.append('struct NativeNutritionEntry:'+read('NativeNutrition').split('struct NativeNutritionEntry:',1)[1].split('@MainActor protocol',1)[0])
(out/'Prelude.swift').write_text('\n'.join(parts))
PY
"${SWIFTC:-swiftc}" -swift-version 5 "$out/Prelude.swift" "$out/native-next/Sources/NativeFoodDiarySync.swift" "$root/DecoderTest.swift" -o "$out/release"
"$out/release" "$fixture"
(cd "$out" && patch -p1 < "$root/../native-food-diary-retry.patch")
"${SWIFTC:-swiftc}" -swift-version 5 -D RETRY_PENDING "$out/Prelude.swift" "$out/native-next/Sources/NativeFoodDiarySync.swift" "$root/DecoderTest.swift" -o "$out/candidate"
"$out/candidate" "$fixture"
