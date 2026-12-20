#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
node "$root/fixtures.mjs" "$temp/fixtures.json"
"${SWIFTC:-swiftc}" -swift-version 5 -module-cache-path "$temp/module-cache" \
  "$root/FinanceCatalogReadAdapter.swift" "$root/AdapterTest.swift" -o "$temp/adapter-test"
"$temp/adapter-test" "$temp/fixtures.json"
