#!/usr/bin/env python3
"""M6.2 smoke checks for cross-module function and state initialization order."""
from pathlib import Path
import re, subprocess, sys
ROOT=Path(__file__).resolve().parents[1]
bundle=ROOT/'dist/pwa/index.bundle.html'
if not bundle.is_file():
    raise SystemExit('FAIL: dist/pwa/index.bundle.html missing; run python tools/build.py')
html=bundle.read_text(encoding='utf-8')
checks=[]
def check(name, condition):
    checks.append((name, bool(condition)))
    print(f"[{'PASS' if condition else 'FAIL'}] {name}")
check('scanner monitor definition precedes first core invocation', html.find('function renderUsbBtScannerMonitor_') >= 0 and html.find('function renderUsbBtScannerMonitor_') < html.find('renderUsbBtScannerMonitor_(USB_BT_MONITOR.state'))
check('RETURN_SALE_CART declared before showLoginScreen', html.find('let RETURN_SALE_CART=[];') >= 0 and html.find('let RETURN_SALE_CART=[];') < html.find('function showLoginScreen('))
check('RETURN_SALE_CART has one lexical declaration', html.count('let RETURN_SALE_CART=[];') == 1)
# Parse each inline script with Node when available.
node=subprocess.run(['node','--version'],capture_output=True,text=True)
if node.returncode == 0:
    scripts=re.findall(r'<script\b[^>]*>([\s\S]*?)</script\s*>',html,re.I)
    n=0
    for i,src in enumerate(scripts):
        if not src.strip(): continue
        temp=ROOT/'dist'/f'.m62-inline-{i}.js'
        temp.write_text(src,encoding='utf-8')
        result=subprocess.run(['node','--check',str(temp)],capture_output=True,text=True)
        temp.unlink(missing_ok=True)
        if result.returncode:
            print('[FAIL] inline JavaScript syntax:',i,result.stderr)
            raise SystemExit(1)
        n+=1
    check(f'inline JavaScript syntax ({n} script blocks)',True)
else:
    print('[BLOCKED] Node.js unavailable; inline syntax check skipped')
failed=[name for name,ok in checks if not ok]
print(f'\nM6.2 runtime ordering smoke: {len(checks)-len(failed)} PASS, {len(failed)} FAIL')
raise SystemExit(1 if failed else 0)
