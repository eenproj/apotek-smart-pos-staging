#!/usr/bin/env python3
"""Offline smoke test for M6 gate semantics. Does not contact external services."""
import json, subprocess, sys, tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
script=ROOT/'tools/predeploy.py'
# Static package checks should execute, while remote probes and manual evidence remain blocked.
p=subprocess.run([sys.executable,str(script)],cwd=ROOT,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
report=ROOT/'dist/m6/M6-PREDEPLOY-REPORT.json'
assert report.is_file(),p.stdout
r=json.loads(report.read_text(encoding='utf-8'))
assert r['stage'].startswith('M6')
assert any(x['name']=='Staging PWA HTTP probe' and x['status']=='BLOCKED' for x in r['checks'])
assert any(x['name']=='Staging functional test evidence' and x['status']=='PASS' for x in r['checks'])
assert r['summary']['staging_verified'] is False
assert r['summary']['production_release_ready'] is False
print('M6 OFFLINE SMOKE: PASS — functional evidence validated; remote probes not run; staging/production gates remain closed')
