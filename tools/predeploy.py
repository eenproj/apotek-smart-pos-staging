#!/usr/bin/env python3
"""M6 pre-deployment and staging release gate for APOTEK SMART POS.

Default mode is read-only with respect to remote services. --probe performs GET-only
checks against explicitly supplied staging URLs. No login or transaction is submitted.
"""
from __future__ import annotations
import argparse, hashlib, json, re, shutil, subprocess, sys, time, urllib.request, urllib.error, zipfile
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]

def load_json(p): return json.loads(p.read_text(encoding='utf-8'))
def add(rows, name, status, detail='', critical=True):
    rows.append({'name': name, 'status': status, 'detail': detail, 'critical': critical})
def sha256(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for chunk in iter(lambda:f.read(1024*1024), b''): h.update(chunk)
    return h.hexdigest()
def safe_url(value):
    u=urlparse(value or '')
    return u.scheme == 'https' and bool(u.netloc)
def get_url(url, timeout):
    req=urllib.request.Request(url, headers={'User-Agent':'APOTEK-M6-Staging-Probe/1.0','Cache-Control':'no-cache'}, method='GET')
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body=r.read(2*1024*1024)
        return r.status, r.geturl(), r.headers.get('content-type',''), body

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--probe', action='store_true', help='perform safe HTTP GET checks to staging URLs')
    ap.add_argument('--gas-url', default='', help='explicit staging GAS Web App /exec URL (HTTPS)')
    ap.add_argument('--pwa-url', default='', help='explicit staging PWA URL (HTTPS)')
    ap.add_argument('--evidence', default='dist/staging/STAGING-TEST-EVIDENCE.json', help='staging test evidence JSON')
    ap.add_argument('--strict-staging', action='store_true', help='exit 2 unless static checks, URL probes, and staging evidence pass')
    ap.add_argument('--timeout', type=int, default=20)
    args=ap.parse_args()
    rows=[]; logs=[]

    # M5 regression report must exist and report clean status.
    m5=ROOT/'dist/release/M5-VALIDATION-REPORT.json'
    try:
        if not m5.is_file(): raise RuntimeError('M5 report missing; run python tools/validate-release.py first')
        report=load_json(m5); s=report.get('summary',{})
        if not s.get('regression_suite_passed') or not s.get('release_ready'):
            raise RuntimeError(f"M5 not clear: summary={s}")
        add(rows,'M5 regression gate','PASS',f"M5 release_ready=true; score={s.get('quality_score')}")
    except Exception as e: add(rows,'M5 regression gate','FAIL',str(e))

    # M4 package status and ZIP integrity.
    status_file=ROOT/'dist/deploy/DEPLOYMENT-STATUS.json'
    try:
        st=load_json(status_file)
        if not st.get('overall_release_ready'): raise RuntimeError('M4 overall_release_ready is not true')
        for kind in ('gas','pwa'):
            item=st.get('archives',{}).get(kind,{})
            p=ROOT/item.get('path','')
            if not p.is_file(): raise RuntimeError(f'{kind} archive missing: {p}')
            if sha256(p)!=item.get('sha256'): raise RuntimeError(f'{kind} archive SHA-256 mismatch')
            with zipfile.ZipFile(p) as z:
                bad=z.testzip()
                if bad: raise RuntimeError(f'{kind} ZIP CRC failure: {bad}')
        add(rows,'M4 deployment archives','PASS','GAS/PWA ZIP files exist; SHA-256 and CRC checks passed')
    except Exception as e: add(rows,'M4 deployment archives','FAIL',str(e))

    # GAS project entry point and configuration.
    try:
        gasdir=ROOT/'deploy-assets/gas'; gs=sorted(gasdir.rglob('*.gs'))
        if not gs: raise RuntimeError('No .gs backend source found')
        allgs='\n'.join(p.read_text(encoding='utf-8',errors='replace') for p in gs)
        for sym in ('function doGet(', 'function setupDatabase('):
            if sym not in allgs: raise RuntimeError(f'required GAS symbol missing: {sym}')
        manifest=load_json(gasdir/'appsscript.json')
        if manifest.get('runtimeVersion')!='V8' or manifest.get('timeZone')!='Asia/Jakarta':
            raise RuntimeError('GAS manifest runtime/timeZone mismatch')
        web=manifest.get('webapp',{})
        if web.get('executeAs')!='USER_DEPLOYING' or web.get('access')!='ANYONE':
            raise RuntimeError('GAS webapp manifest differs from confirmed Me/Anyone configuration')
        add(rows,'GAS source and manifest','PASS',f'{len(gs)} .gs files; doGet/setupDatabase present; V8/Asia-Jakarta/Me-Anyone')
    except Exception as e: add(rows,'GAS source and manifest','FAIL',str(e))

    # PWA entry and runtime assets; ensure config points to HTTPS GAS URL.
    try:
        pwa_dir=ROOT/'deploy-assets/pwa'; bridge=pwa_dir/'api-bridge.js'; cfg=pwa_dir/'pwa-config.js'
        bundle=ROOT/'dist/pwa/index.bundle.html'
        if not (bridge.is_file() and cfg.is_file() and bundle.is_file()): raise RuntimeError('PWA bundle or runtime asset missing')
        bt=bridge.read_text(encoding='utf-8',errors='replace'); ct=cfg.read_text(encoding='utf-8',errors='replace')
        for token in ('ApotekApiBridge','restoreSession','getAccessToken','isAuthenticated'):
            if token not in bt: raise RuntimeError(f'API Bridge token missing: {token}')
        m=re.search(r'gasWebAppUrl\s*:\s*[\'\"]([^\'\"]+)',ct)
        if not m or not safe_url(m.group(1)): raise RuntimeError('pwa-config gasWebAppUrl missing or not HTTPS')
        if 'index.bundle.html' not in (ROOT/'dist/deploy/DEPLOYMENT-STATUS.json').read_text(encoding='utf-8') and not bundle.exists():
            raise RuntimeError('PWA bundle not registered in deployment status')
        add(rows,'PWA entry and runtime assets','PASS',f'bundle={bundle.stat().st_size} bytes; bridge/config present; configured GAS URL is HTTPS')
    except Exception as e: add(rows,'PWA entry and runtime assets','FAIL',str(e))

    # Secret hygiene: reject obvious credential literals in public PWA config.
    try:
        text=(ROOT/'deploy-assets/pwa/pwa-config.js').read_text(encoding='utf-8',errors='replace')
        patterns=[r'(?i)(api[_-]?key|client[_-]?secret|private[_-]?key|password)\s*[:=]\s*[\'\"][^\'\"]{8,}[\'\"]', r'(?i)Bearer\s+[A-Za-z0-9._-]{20,}']
        hits=[p for p in patterns if re.search(p,text)]
        if hits: raise RuntimeError('possible hard-coded secret/credential detected in public PWA config')
        add(rows,'Public PWA config secret scan','PASS','No obvious hard-coded credential pattern detected (heuristic scan)')
    except Exception as e: add(rows,'Public PWA config secret scan','FAIL',str(e))

    # Explicit staging URL validation; never silently reuse production URL from config.
    if args.probe:
        for name,url in (('Staging PWA HTTP probe',args.pwa_url),('Staging GAS HTTP probe',args.gas_url)):
            try:
                if not safe_url(url): raise RuntimeError('provide an explicit HTTPS staging URL; production URL is not inferred')
                code,final,ctype,body=get_url(url,args.timeout)
                if code<200 or code>=400: raise RuntimeError(f'HTTP status {code}')
                if name.startswith('Staging PWA'):
                    sample=body[:500000].decode('utf-8','ignore').lower()
                    if not ('<html' in sample or '<!doctype html' in sample): raise RuntimeError('response does not look like an HTML app shell')
                add(rows,name,'PASS',f'HTTP {code}; final host={urlparse(final).netloc}; content-type={ctype}; GET only')
            except Exception as e: add(rows,name,'FAIL',str(e))
    else:
        add(rows,'Staging PWA HTTP probe','BLOCKED','Not run; use --probe with explicit staging PWA URL',True)
        add(rows,'Staging GAS HTTP probe','BLOCKED','Not run; use --probe with explicit staging GAS /exec URL',True)

    # Human-operated evidence file: all named test cases must explicitly pass.
    evidence_path=ROOT/args.evidence
    evidence_complete=False
    try:
        ev=load_json(evidence_path)
        required=['staging_login_admin','staging_login_cashier','tenant_isolation','master_product_read','barcode_camera_desktop','barcode_camera_mobile','offline_product_lookup','server_price_stock_validation','sale_commit_once','duplicate_request_protection','stock_batch_fefo','reports_and_stock_card','session_persistence','logout_and_session_expiry','console_and_network_review','rollback_package_ready']
        tests=ev.get('tests',{})
        missing=[k for k in required if tests.get(k)!='PASS']
        if missing: raise RuntimeError('evidence incomplete/not PASS: '+', '.join(missing))
        if ev.get('environment')!='staging' or not ev.get('tested_by') or not ev.get('tested_at'):
            raise RuntimeError('evidence must identify environment=staging, tested_by, and tested_at')
        evidence_complete=True
        add(rows,'Staging functional test evidence','PASS',f'{len(required)} required test cases explicitly marked PASS; tester and timestamp recorded')
    except FileNotFoundError:
        add(rows,'Staging functional test evidence','BLOCKED',f'evidence file not found: {args.evidence}',True)
    except Exception as e: add(rows,'Staging functional test evidence','BLOCKED',str(e),True)

    passed=sum(x['status']=='PASS' for x in rows); failed=sum(x['status']=='FAIL' for x in rows)
    blocked=sum(x['status']=='BLOCKED' for x in rows); skipped=sum(x['status']=='SKIP' for x in rows)
    static_fail=any(x['critical'] and x['status'] in ('FAIL','SKIP') for x in rows if 'HTTP probe' not in x['name'] and x['name']!='Staging functional test evidence')
    static_ready=not static_fail
    staging_ready=bool(args.probe) and all(x['status']=='PASS' for x in rows if 'HTTP probe' in x['name']) and evidence_complete
    production_ready=static_ready and staging_ready and failed==0
    result={
      'stage':'M6 — Pre-Deployment Verification & Staging Release Gate',
      'generated_at_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),
      'summary':{'passed':passed,'failed':failed,'blocked':blocked,'skipped':skipped,'static_predeploy_ready':static_ready,'staging_verified':staging_ready,'production_release_ready':production_ready},
      'staging_probe':{'enabled':bool(args.probe),'gas_url_supplied':bool(args.gas_url),'pwa_url_supplied':bool(args.pwa_url),'method':'GET only; no login or transaction mutation'},
      'evidence_file':args.evidence,
      'checks':rows,
      'limitations':['HTTP GET proves only that a URL responds; it does not prove authentication, database connectivity, camera operation, or transaction correctness.','Production release remains blocked until explicit staging probes and all functional evidence cases pass.','No production URL is automatically probed and no deployment is performed.']
    }
    out=ROOT/'dist/m6'; out.mkdir(parents=True,exist_ok=True)
    (out/'M6-PREDEPLOY-REPORT.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    lines=['APOTEK SMART POS — M6 PRE-DEPLOYMENT REPORT',
      f"Static pre-deploy: {'READY' if static_ready else 'NOT READY'}",
      f"Staging verified: {'YES' if staging_ready else 'NO'}",
      f"Production release: {'AUTHORIZED' if production_ready else 'BLOCKED'}",
      f"PASS={passed} FAIL={failed} BLOCKED={blocked} SKIP={skipped}",'','CHECKS:']
    lines += [f"[{x['status']}] {x['name']} — {x['detail']}" for x in rows]
    lines += ['','No deployment was performed.']
    (out/'M6-PREDEPLOY-REPORT.txt').write_text('\n'.join(lines)+'\n',encoding='utf-8')
    print('\n'.join(lines))
    if args.strict_staging and not production_ready: return 2
    if failed: return 1
    return 0

if __name__=='__main__': raise SystemExit(main())
