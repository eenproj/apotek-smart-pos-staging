#!/usr/bin/env python3
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
bundle = root / "dist/pwa/index.bundle.html"
entry = root / "index.html"

if not bundle.is_file() or not entry.is_file():
    raise SystemExit("FAIL: index.html or dist/pwa/index.bundle.html missing")

bundle_bytes = bundle.read_bytes()
entry_bytes = entry.read_bytes()
source = bundle_bytes.decode("utf-8", errors="replace")

checks = []
def check(name, ok):
    checks.append(bool(ok))
    print(f"[{'PASS' if ok else 'FAIL'}] {name}")

check(
    "GitHub Pages root index matches current PWA bundle byte-for-byte",
    entry_bytes == bundle_bytes,
)
check(
    "Lifecycle compatibility alias present",
    "global.APOTEK_LIFECYCLE=global.ApotekLifecycle" in source,
)

feature_decl = source.find("let FEATURE_ACCESS={};")
feature_use = source.find("function applyAdminMenuVisibility")
check(
    "FEATURE_ACCESS declared before sidebar visibility function",
    feature_decl >= 0 and feature_use >= 0 and feature_decl < feature_use,
)

cart_decl = source.find("let RETURN_SALE_CART=[];")
login_fn = source.find("function showLoginScreen(")
check(
    "RETURN_SALE_CART declared before showLoginScreen",
    cart_decl >= 0 and login_fn >= 0 and cart_decl < login_fn,
)

scanner_def = source.find("function renderUsbBtScannerMonitor_")
# Exclude the function declaration itself; locate an actual call expression.
scanner_call = re.search(
    r"(?<!function )renderUsbBtScannerMonitor_\s*\(", source
)
check(
    "Scanner monitor definition precedes first call",
    scanner_def >= 0 and scanner_call is not None and scanner_def < scanner_call.start(),
)

passed = sum(checks)
failed = len(checks) - passed
print(f"\nM6.3 root/bundle sync smoke: {passed} PASS, {failed} FAIL")
raise SystemExit(0 if failed == 0 else 1)
