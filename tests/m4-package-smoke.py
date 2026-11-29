#!/usr/bin/env python3
"""M4 packaging smoke test with dynamic GAS/PWA release gates."""
from pathlib import Path
import hashlib, json, subprocess, sys, zipfile
ROOT=Path(__file__).resolve().parents[1]

def run(args, expect=0):
    p=subprocess.run(args,cwd=ROOT,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    print(p.stdout,end='')
    if p.returncode!=expect:
        raise SystemExit(f'Expected exit {expect}, got {p.returncode}')
    return p

print('== M4 package pipeline (dynamic gates) ==')
run([sys.executable,str(ROOT/'tools/package-deployments.py')])
status=json.loads((ROOT/'dist/deploy/DEPLOYMENT-STATUS.json').read_text(encoding='utf-8'))
assert status['deployment_performed'] is False
manifest_data=json.loads((ROOT/'BUILD-MANIFEST.json').read_text(encoding='utf-8'))
expected_html_count=len(manifest_data['files'])
assert status['gas']['frontend_html_count']==expected_html_count

gas_src=ROOT/'deploy-assets/gas'
actual_gs=sorted(p.relative_to(gas_src).as_posix() for p in gas_src.rglob('*.gs')) if gas_src.exists() else []
manifest_exists=(gas_src/'appsscript.json').is_file()
expected_gas_missing=[]
if not actual_gs: expected_gas_missing.append('Backend GAS: minimal satu file .gs (misalnya Code.gs)')
if not manifest_exists: expected_gas_missing.append('appsscript.json')
assert status['gas']['backend_gs_files']==actual_gs
assert status['gas']['has_appsscript_json'] is manifest_exists
assert status['gas']['missing_requirements']==expected_gas_missing
assert status['gas']['release_ready'] is (not expected_gas_missing)
if manifest_exists:
    app=json.loads((gas_src/'appsscript.json').read_text(encoding='utf-8'))
    assert app.get('runtimeVersion')=='V8'
    assert app.get('timeZone')=='Asia/Jakarta'
    assert app.get('webapp',{}).get('executeAs')=='USER_DEPLOYING'
    assert app.get('webapp',{}).get('access')=='ANYONE'

pwa_src=ROOT/'deploy-assets/pwa'
required=['pwa-config.js','api-bridge.js']
expected_pwa_missing=[f'PWA runtime asset: {x}' for x in required if not (pwa_src/x).is_file()]
assert status['pwa']['missing_requirements']==expected_pwa_missing
assert status['pwa']['release_ready'] is (not expected_pwa_missing)
assert status['overall_release_ready'] is (status['gas']['release_ready'] and status['pwa']['release_ready'])
assert (ROOT/'dist/deploy/pwa/index.html').read_bytes()==(ROOT/'dist/pwa/index.bundle.html').read_bytes()
print('PASS: PWA index.html exactly matches M3 bundle')

for key in ('gas','pwa'):
    ap=ROOT/status['archives'][key]['path']
    assert ap.is_file()
    with zipfile.ZipFile(ap) as z:
        assert z.testzip() is None
        names=z.namelist()
        assert names and all(not n.startswith('.') and 'README' not in n and 'METADATA' not in n for n in names)
        if key=='gas':
            assert 'index.html' in names
            assert len([n for n in names if n.endswith('.html')])==expected_html_count
            assert sorted(n for n in names if n.endswith('.gs'))==actual_gs
            assert ('appsscript.json' in names) is manifest_exists
            assert all(n.endswith(('.html','.gs')) or n=='appsscript.json' for n in names)
        else:
            assert 'index.html' in names
            for name in required: assert (name in names) is ((pwa_src/name).is_file())
    digest=hashlib.sha256(ap.read_bytes()).hexdigest()
    assert digest==status['archives'][key]['sha256']
    print(f'PASS: {key.upper()} archive valid; SHA-256 matches')
print('GAS release readiness:', 'READY' if status['gas']['release_ready'] else 'NOT READY')
print('PWA release readiness:', 'READY' if status['pwa']['release_ready'] else 'NOT READY')
print('Overall release readiness:', 'READY' if status['overall_release_ready'] else 'NOT READY')
print('M4 SMOKE TEST: PASS (readiness follows actual files; no forced READY/NOT READY)')
