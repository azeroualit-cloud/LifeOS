#!/usr/bin/env python3
"""IPA 101 gate: the Bloom map, the «Luoghi» category, the «Fonte» filter and the people «Unisci» button must not exist.
Checks the sources and the packaged binary. Usage: verify-ipa101-absent.py [path-to.ipa]"""
import re, subprocess, sys, zipfile
from pathlib import Path

SOURCE_BAD = re.compile(r'Unisci|"Luoghi"|Luoghi"\)|"Fonte"|Filtra per fonte|MKMapView|ClusteredPlacesMap|mapGroups|openedPlace|NativeBloomPinEditor|sectionSwitch.*Mappa')
bad = []
for path in Path("native-next").rglob("*.swift"):
    if "Tests" in path.parts or "UITests" in path.parts:
        continue
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if SOURCE_BAD.search(line):
            bad.append(f"{path}:{number}: {line.strip()[:120]}")
if len(sys.argv) > 1:
    with zipfile.ZipFile(sys.argv[1]) as archive:
        binary = archive.read("Payload/LifeOSProbe.app/LifeOSProbe")
    for needle in (b"Unisci", b"MKMapView", b"NativeBloomClusteredPlacesMap", b"NativeBloomPinEditor"):
        if needle in binary:
            bad.append("binary contains " + needle.decode())
if bad:
    print("\n".join(bad)); sys.exit(1)
print("OK: no Bloom map, no Luoghi category, no Fonte filter, no Unisci button")
