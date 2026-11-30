#!/usr/bin/env python3
"""M6.4 feature dependency smoke test (robust dispatch-map parsing)."""
from pathlib import Path
import re, subprocess, shutil, sys

ROOT = Path(__file__).resolve().parents[1]

def first_existing(*paths):
    for p in paths:
        q = ROOT / p
        if q.is_file():
            return q
    return None

core_path = first_existing(
    "src/runtime/legacy-core/js_global_core.html",
    "src/js_global_core.html",
    "js_global_core.html"
)
loader_path = first_existing(
    "src/runtime/module-loader/js_feature_loader.html",
    "src/runtime/feature-loader/js_feature_loader.html",
    "src/js_feature_loader.html",
    "js_feature_loader.html"
)
master_path = first_existing(
    "src/features/master-data/js_master_data.html",
    "src/js_master_data.html",
    "js_master_data.html"
)
dashboard_path = first_existing(
    "src/features/dashboard/js_dashboard.html",
    "src/js_dashboard.html",
    "js_dashboard.html"
)
bundle = ROOT / "dist/pwa/index.bundle.html"
entry = ROOT / "index.html"

checks = []
def check(label, ok):
    checks.append(bool(ok))
    print(f"[{'PASS' if ok else 'FAIL'}] {label}")

def read(path):
    return path.read_text(encoding="utf-8") if path else ""

core = read(core_path)
loader = read(loader_path)
master = read(master_path)
dashboard = read(dashboard_path)

# Extract the dispatch object without depending on whitespace around its closing brace.
dispatch_match = re.search(r"\bconst\s+f\s*=\s*\{(?P<body>.*?)\}\s*;\s*if\s*\(\s*f\s*\[\s*p\s*\]\s*\)", core, re.S)
if not dispatch_match:
    # Alternate formatting: whitespace or optional const declaration.
    dispatch_match = re.search(r"\b(?:const|let|var)\s+f\s*=\s*\{(?P<body>.*?)\}\s*;\s*if\s*\(\s*f\s*\[\s*p\s*\]\s*\)", core, re.S)
body = dispatch_match.group("body") if dispatch_match else ""

check("Core page dispatch map exists", bool(dispatch_match))

required = [
    "dashboard","produk","supplier","users","rencana","pesanan","pembelian",
    "returBeli","kasir","penjualan","returJual","stok","opname","kartuStok",
    "laporan","profilApotek","pengaturan","backupRestore","printerStruk",
    "auditLog","licenses","tenants","systemHealthDashboard","systemHealth",
    "dataIntegrity","dataArchiving"
]
# Match each key's property value as a zero-argument arrow callback.
callback_keys = [
    key for key in required
    if re.search(r"(?<![\w$])" + re.escape(key) + r"\s*:\s*\(\s*\)\s*=>", body)
]
check("Lazy renderer references are deferred through callbacks",
      bool(body) and len(callback_keys) == len(required))
if body and len(callback_keys) != len(required):
    print("  Missing callback keys:", ", ".join(k for k in required if k not in callback_keys))

# Reject only direct eager property assignment, not callback bodies.
check("No eager renderProduk identifier in dispatch map",
      bool(body) and not re.search(r"(?<![\w$])produk\s*:\s*renderProduk\s*(?:[,}]|$)", body))

check("Master-data loader registers renderProduk export",
      bool(re.search(r"master_data\s*:\s*\{[^}]*payload\s*:\s*['\"]master_data['\"][^}]*export\s*:\s*['\"]renderProduk['\"]", loader, re.S)))
check("Master-data payload defines renderProduk",
      bool(re.search(r"\bfunction\s+renderProduk\s*\(", master)))
check("Dashboard payload defines its declared renderer",
      bool(re.search(r"\bfunction\s+renderDashboard\s*\(", dashboard)))
check("Dashboard and master-data remain separate lazy modules",
      bool(re.search(r"dashboard\s*:\s*\{[^}]*payload\s*:\s*['\"]dashboard['\"]", loader, re.S)) and
      bool(re.search(r"master_data\s*:\s*\{[^}]*payload\s*:\s*['\"]master_data['\"]", loader, re.S)))
check("Root index matches generated PWA bundle",
      bundle.is_file() and entry.is_file() and bundle.read_bytes() == entry.read_bytes())

node = shutil.which("node")
syntax_ok = bool(node and bundle.is_file())
if syntax_ok:
    html = bundle.read_text(encoding="utf-8", errors="replace")
    scripts = re.findall(r"<script\b[^>]*>(.*?)</script\s*>", html, re.I | re.S)
    for i, source in enumerate(scripts):
        if not source.strip():
            continue
        tmp = ROOT / "tests" / f".m64-script-{i}.js"
        tmp.write_text(source, encoding="utf-8")
        result = subprocess.run([node, "--check", str(tmp)], capture_output=True, text=True)
        tmp.unlink(missing_ok=True)
        if result.returncode:
            syntax_ok = False
            print("  Node syntax detail:", result.stderr[:500])
            break
check("Inline JavaScript syntax" if node else "Node.js available for syntax check", syntax_ok)

print(f"\nM6.4 feature dependency smoke: {sum(checks)} PASS, {len(checks)-sum(checks)} FAIL")
raise SystemExit(0 if all(checks) else 1)
