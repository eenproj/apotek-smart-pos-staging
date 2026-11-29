#!/usr/bin/env python3
"""M3 assembler, baseline parity, and Stage 7/8 smoke validation."""
from pathlib import Path
import hashlib, json, subprocess, sys
ROOT=Path(__file__).resolve().parents[1]
def run(cmd,cwd=ROOT,required=True):
    p=subprocess.run(cmd,cwd=cwd,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    print(p.stdout,end='')
    if required and p.returncode: raise SystemExit(p.returncode)
    return p.returncode
print('== M3 build + immutable Stage 8 baseline verification ==')
run([sys.executable,str(ROOT/'tools/build.py'),'--verify-baseline'])
manifest=json.loads((ROOT/'BUILD-MANIFEST.json').read_text(encoding='utf-8'))
for item in manifest['files']:
    source=ROOT/item['source']; target=ROOT/'dist/gas'/item['output']
    if source.read_bytes()!=target.read_bytes(): raise SystemExit('FAIL: flattened output differs: '+item['output'])
print(f'PASS: {len(manifest["files"])} flattened files byte-identical to src/')
base=(ROOT/'compat/stage8-flat-baseline/index.bundle.html').read_bytes()
pwa=(ROOT/'dist/pwa/index.bundle.html').read_bytes()
if base!=pwa: raise SystemExit('FAIL: PWA bundle differs from Stage 8 baseline')
print('PASS: PWA bundle byte-identical to Stage 8 baseline')
node_ok=run(['node','--version'],required=False)==0
if node_ok:
    tests=[ROOT/'tests/stage7-loader-smoke.cjs',ROOT/'tests/stage8-performance-monitor-smoke.cjs']
    for test in tests:
        print('== '+test.name+' ==')
        run(['node',str(test)],cwd=ROOT/'dist/gas')
else:
    print('SKIP: Node.js unavailable; Stage 7/8 JavaScript smoke tests not run')
print('M3 SMOKE TEST: PASS')
