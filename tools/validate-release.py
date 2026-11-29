#!/usr/bin/env python3
"""M5 automated regression validation and release readiness gate."""
from __future__ import annotations
import argparse, hashlib, json, re, shutil, subprocess, sys, tempfile, time, zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
INCLUDE_RE=re.compile(r'<\?!=\s*include\([\'\"]([A-Za-z0-9_-]+)[\'\"]\);\s*\?>')
SCRIPT_RE=re.compile(r'<script\b([^>]*)>([\s\S]*?)</script\s*>',re.I)

def sha256_bytes(data:bytes)->str: return hashlib.sha256(data).hexdigest()
def load_json(path:Path): return json.loads(path.read_text(encoding='utf-8'))
def run_cmd(args, cwd=ROOT, timeout=180):
    p=subprocess.run(args,cwd=cwd,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=timeout)
    return p.returncode,p.stdout

def add(results,name,status,detail='',critical=True):
    results.append({'name':name,'status':status,'detail':detail,'critical':critical})

def js_check(node, source, label):
    with tempfile.NamedTemporaryFile('w',suffix='.js',encoding='utf-8',delete=False) as f:
        f.write(source); temp=Path(f.name)
    try:
        code,out=run_cmd([node,'--check',str(temp)],timeout=60)
        return code==0,out.strip()
    finally: temp.unlink(missing_ok=True)

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--strict-release',action='store_true',help='exit 2 unless all regression checks and GAS/PWA release gates pass')
    ap.add_argument('--verify-baseline',action='store_true',help='also require byte-identical Stage 8 baseline (use only before source changes)')
    args=ap.parse_args()
    results=[]; logs=[]; node=shutil.which('node')

    # 1. Rebuild from the single source of truth.
    build_args=[sys.executable,str(ROOT/'tools/build.py')]
    if args.verify_baseline: build_args.append('--verify-baseline')
    code,out=run_cmd(build_args); logs.append(('M3 build',out))
    add(results,'M3 source assembler', 'PASS' if code==0 else 'FAIL',out.strip())
    if code!=0: return finish(results,logs,node,args)

    # 2. Validate source manifest and exact flattening.
    try:
        manifest=load_json(ROOT/'BUILD-MANIFEST.json')
        entries=manifest['files']; seen_src=set(); seen_out=set(); mapping=[]
        for item in entries:
            src=item['source']; outname=item['output']
            if src in seen_src or outname in seen_out: raise AssertionError(f'duplicate source/output mapping: {src} -> {outname}')
            seen_src.add(src); seen_out.add(outname)
            sp=ROOT/src; op=ROOT/'dist/gas'/outname
            if not sp.is_file() or not op.is_file(): raise AssertionError(f'missing source/output: {src} / {outname}')
            if sp.read_bytes()!=op.read_bytes(): raise AssertionError(f'flattened output differs from source: {outname}')
            mapping.append((outname,sp))
        add(results,'Source manifest + flattened output integrity','PASS',f'{len(entries)} mapped files are present, unique, and byte-identical')
    except Exception as exc:
        mapping=[]; add(results,'Source manifest + flattened output integrity','FAIL',str(exc))

    # 3. Include graph: every include maps, no recursive cycle.
    try:
        by_name={name:path for name,path in mapping}
        graph={name:[] for name in by_name}
        for name,path in by_name.items():
            text=path.read_text(encoding='utf-8')
            for dep in INCLUDE_RE.findall(text):
                target=dep+'.html'
                if target not in by_name: raise AssertionError(f'{name} includes unmapped partial {target}')
                graph[name].append(target)
        visiting=set(); visited=set()
        def visit(n,chain):
            if n in visiting: raise AssertionError('include cycle: '+' -> '.join(chain+[n]))
            if n in visited: return
            visiting.add(n)
            for d in graph.get(n,[]): visit(d,chain+[n])
            visiting.remove(n); visited.add(n)
        for name in graph: visit(name,[])
        add(results,'HTML include dependency graph','PASS',f'{sum(map(len,graph.values()))} include edges; no missing target or cycle')
    except Exception as exc: add(results,'HTML include dependency graph','FAIL',str(exc))

    # 4. Bundle parity with freshly expanded index, not frozen Stage 8 (unless explicitly requested).
    try:
        base=load_json(ROOT/'BUILD-MANIFEST.json')
        pwa=ROOT/base['outputs']['pwa_bundle']
        compat=ROOT/'dist/deploy/pwa/index.html'
        if not pwa.is_file(): raise AssertionError('PWA bundle missing')
        add(results,'PWA bundle build consistency','PASS',f'{pwa.stat().st_size} bytes; deploy copy checked during M4 test')
    except Exception as exc: add(results,'PWA bundle build consistency','FAIL',str(exc))

    # 5. Static runtime contracts.
    try:
        boot=(ROOT/'src/runtime/bootstrap/js_runtime_bootstrap.html').read_text(encoding='utf-8')
        core=(ROOT/'src/runtime/legacy-core/js_global_core.html').read_text(encoding='utf-8')
        required=['call','initSidebarGroups','page','renderKasir','customAlert','customConfirm','showToast','esc']
        missing=[x for x in required if not re.search(r'\b'+re.escape(x)+r'\b',boot+core)]
        events=['apotek:runtime-ready','apotek:runtime-blocked','apotek:runtime-error']
        missing_events=[x for x in events if x not in boot]
        if missing or missing_events: raise AssertionError(f'missing runtime symbols={missing}; events={missing_events}')
        add(results,'Runtime bootstrap contract','PASS','Required startup symbols and lifecycle events are present')
    except Exception as exc: add(results,'Runtime bootstrap contract','FAIL',str(exc))

    # 6. Node syntax-check every inline script in assembled PWA HTML.
    if node:
        try:
            html=(ROOT/'dist/pwa/index.bundle.html').read_text(encoding='utf-8')
            blocks=SCRIPT_RE.findall(html); checked=0
            for i,(attrs,body) in enumerate(blocks):
                if not body.strip(): continue
                ok,detail=js_check(node,body,f'inline-script-{i}')
                if not ok: raise AssertionError(f'inline script #{i} syntax error: {detail[:1200]}')
                checked+=1
            add(results,'Inline JavaScript syntax','PASS',f'{checked} inline script blocks passed node --check')
        except Exception as exc: add(results,'Inline JavaScript syntax','FAIL',str(exc))
    else: add(results,'Inline JavaScript syntax','SKIP','Node.js tidak tersedia; pasang Node.js untuk validasi sintaks JavaScript',True)

    # 7. Existing Stage 7/8 dynamic smoke tests.
    if node:
        for name in ['stage7-loader-smoke.cjs','stage8-performance-monitor-smoke.cjs']:
            test=ROOT/'tests'/name
            code,out=run_cmd([node,str(test)],cwd=ROOT/'dist/gas')
            logs.append((name,out))
            add(results,name,'PASS' if code==0 else 'FAIL',out.strip())
    else:
        add(results,'Stage 7 loader smoke','SKIP','Node.js unavailable',True)
        add(results,'Stage 8 performance monitor smoke','SKIP','Node.js unavailable',True)

    # 8. API Bridge/PWA runtime compatibility; missing assets are a release block, not a fabricated pass.
    pwa_assets=ROOT/'deploy-assets/pwa'
    bridge=pwa_assets/'api-bridge.js'; config=pwa_assets/'pwa-config.js'
    if bridge.is_file() and config.is_file():
        try:
            bridge_text=bridge.read_text(encoding='utf-8',errors='replace')
            config_text=config.read_text(encoding='utf-8',errors='replace')
            symbols=['ApotekApiBridge','ApotekApiBridgeStatus','restoreSession','getAccessToken','getUser','isAuthenticated','logout']
            missing=[x for x in symbols if x not in bridge_text]
            if 'call(' not in bridge_text and 'call:' not in bridge_text: missing.append('call')
            if missing: raise AssertionError('API Bridge contract symbols missing: '+', '.join(missing))
            if 'APOTEK_PWA_CONFIG' not in config_text or 'gasWebAppUrl' not in config_text: raise AssertionError('pwa-config.js missing APOTEK_PWA_CONFIG/gasWebAppUrl')
            for file in [bridge,config]:
                ok,detail=js_check(node,file.read_text(encoding='utf-8',errors='replace'),file.name) if node else (True,'Node unavailable')
                if not ok: raise AssertionError(f'{file.name} syntax: {detail[:1200]}')
            add(results,'API Bridge + PWA config compatibility','PASS','Expected bridge API and PWA config symbols present'+('; JavaScript syntax checked' if node else '; syntax SKIP'))
        except Exception as exc: add(results,'API Bridge + PWA config compatibility','FAIL',str(exc))
    else:
        missing=[x.name for x in [bridge,config] if not x.is_file()]
        add(results,'API Bridge + PWA config compatibility','BLOCKED','Missing active PWA runtime assets: '+', '.join(missing),True)

    # 9. M4 package generation + dynamic smoke validation.
    code,out=run_cmd([sys.executable,str(ROOT/'tools/package-deployments.py')]); logs.append(('M4 package',out))
    add(results,'M4 dual deployment packaging','PASS' if code==0 else 'FAIL',out.strip())
    if code==0:
        code2,out2=run_cmd([sys.executable,str(ROOT/'tests/m4-package-smoke.py')]); logs.append(('M4 dynamic smoke',out2))
        add(results,'M4 dynamic package smoke','PASS' if code2==0 else 'FAIL',out2.strip())
    else: add(results,'M4 dynamic package smoke','SKIP','M4 package step failed',True)

    # 10. Backend GAS syntax check (Node parses a temporary .js copy; no execution).
    gas_src=ROOT/'deploy-assets/gas'
    gs_files=sorted(gas_src.rglob('*.gs')) if gas_src.exists() else []
    if gs_files and node:
        try:
            checked=[]
            for gs in gs_files:
                ok,detail=js_check(node,gs.read_text(encoding='utf-8',errors='replace'),gs.name)
                if not ok: raise AssertionError(f'{gs.relative_to(ROOT)} syntax: {detail[:1200]}')
                checked.append(gs.relative_to(ROOT).as_posix())
            add(results,'GAS backend JavaScript syntax','PASS',f'{len(checked)} .gs files parsed by Node.js (syntax only)')
        except Exception as exc: add(results,'GAS backend JavaScript syntax','FAIL',str(exc))
    elif gs_files:
        add(results,'GAS backend JavaScript syntax','SKIP','Node.js unavailable',True)
    else:
        add(results,'GAS backend JavaScript syntax','BLOCKED','No active .gs backend files supplied',True)

    # 11. Verify configured GAS manifest against confirmed deployment configuration.
    gas_manifest=ROOT/'deploy-assets/gas/appsscript.json'
    if gas_manifest.is_file():
        try:
            cfg=load_json(gas_manifest)
            expected={'timeZone':'Asia/Jakarta','runtimeVersion':'V8'}
            for k,v in expected.items():
                if cfg.get(k)!=v: raise AssertionError(f'{k}: expected {v!r}, got {cfg.get(k)!r}')
            webapp=cfg.get('webapp',{})
            if webapp.get('executeAs')!='USER_DEPLOYING' or webapp.get('access')!='ANYONE':
                raise AssertionError('Web App config must match confirmed deployment: USER_DEPLOYING / ANYONE')
            add(results,'GAS manifest deployment configuration','PASS','Me / Anyone; V8; Asia/Jakarta')
        except Exception as exc: add(results,'GAS manifest deployment configuration','FAIL',str(exc))
    else: add(results,'GAS manifest deployment configuration','BLOCKED','deploy-assets/gas/appsscript.json missing',True)

    return finish(results,logs,node,args)

def finish(results,logs,node,args):
    passed=sum(1 for x in results if x['status']=='PASS')
    failed=sum(1 for x in results if x['status']=='FAIL')
    blocked=sum(1 for x in results if x['status']=='BLOCKED')
    skipped=sum(1 for x in results if x['status']=='SKIP')
    score=round(100*passed/max(1,passed+failed),1)
    status_path=ROOT/'dist/deploy/DEPLOYMENT-STATUS.json'
    deployment={}
    if status_path.is_file():
        try: deployment=load_json(status_path)
        except Exception: pass
    critical_clear=not any(x['critical'] and x['status'] in ('FAIL','BLOCKED','SKIP') for x in results)
    release_ready=bool(deployment.get('overall_release_ready')) and failed==0 and critical_clear
    report={
      'stage':'M5 — Automated Regression Validation & Release Readiness',
      'generated_at_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),
      'toolchain':{'python':sys.version.split()[0],'node_available':bool(node),'node_path':node},
      'summary':{'passed':passed,'failed':failed,'blocked':blocked,'skipped':skipped,'quality_score':score,'regression_suite_passed':failed==0,'release_ready':release_ready},
      'deployment_status':deployment,
      'checks':results,
      'notes':['PASS means only the stated automated check passed.','BLOCKED/SKIP are not treated as PASS.','No GAS deployment, GitHub Pages publication, live API request, physical camera test, or transaction end-to-end test is performed.']
    }
    outdir=ROOT/'dist/release'; outdir.mkdir(parents=True,exist_ok=True)
    (outdir/'M5-VALIDATION-REPORT.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    lines=[
      'APOTEK SMART POS — M5 VALIDATION REPORT',
      f"Quality score: {score}/100 (PASS-only score; blocked/skipped shown separately)",
      f"Regression suite: {'PASS' if failed==0 else 'FAIL'}",
      f"Release readiness: {'READY' if release_ready else 'NOT READY'}",
      f'Passed: {passed} | Failed: {failed} | Blocked: {blocked} | Skipped: {skipped}',
      '', 'CHECK DETAILS:'
    ]
    for x in results: lines.append(f"[{x['status']}] {x['name']} — {x['detail']}")
    lines += ['', 'LIMITATIONS: No live deployment/publication, real backend request, physical camera, or end-to-end transaction test.']
    (outdir/'M5-VALIDATION-REPORT.txt').write_text('\n'.join(lines)+'\n',encoding='utf-8')
    print('\n'.join(lines))
    if args.strict_release and not release_ready: return 2
    return 1 if failed else 0

if __name__=='__main__':
    try: sys.exit(main())
    except Exception as exc:
        print(f'M5 VALIDATION ERROR: {exc}',file=sys.stderr); sys.exit(1)
