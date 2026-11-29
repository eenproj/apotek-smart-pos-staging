#!/usr/bin/env python3
"""Build and package APOTEK SMART POS GAS and PWA deployment artifacts."""
from __future__ import annotations
import argparse, hashlib, json, shutil, subprocess, sys, zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
MANIFEST=ROOT/'DEPLOYMENT-MANIFEST.json'
MARKER='.apotek-deploy-package.json'
FIXED_ZIP_TIME=(2020,1,1,0,0,0)

def sha256(path: Path)->str:
    h=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''): h.update(block)
    return h.hexdigest()

def write_json(path:Path,obj):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_name(path.name+'.tmp')
    tmp.write_text(json.dumps(obj,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    tmp.replace(path)

def preserved_unowned_path(marker_path:Path)->Path:
    # Keep any pre-existing, unmarked directory intact for manual inspection.
    return ROOT/'dist/deploy/.preserved-unowned'/marker_path.stem

def preflight_owned_dirs(items):
    # Check every output before moving/replacing any of them, avoiding a
    # half-updated GAS/PWA package if one destination cannot be preserved.
    for path, marker_path in items:
        if not path.exists():
            continue
        legacy_marker=path/MARKER
        if marker_path.is_file() or legacy_marker.is_file():
            continue
        backup=preserved_unowned_path(marker_path)
        if backup.exists():
            raise RuntimeError(
                f'Unowned directory still exists and its preservation location is occupied: '
                f'{path} -> {backup}. Inspect both directories; nothing was changed.'
            )

def reset_owned_dir(path:Path, marker_path:Path):
    if path.exists():
        legacy_marker=path/MARKER
        if marker_path.is_file() or legacy_marker.is_file():
            shutil.rmtree(path)
        else:
            backup=preserved_unowned_path(marker_path)
            backup.parent.mkdir(parents=True,exist_ok=True)
            shutil.move(str(path),str(backup))
            print(f'  PRESERVED unowned directory: {backup.relative_to(ROOT)}')
    path.mkdir(parents=True,exist_ok=True)
    marker_path.parent.mkdir(parents=True,exist_ok=True)
    write_json(marker_path,{'builder':'tools/package-deployments.py','owned_output':path.relative_to(ROOT).as_posix()})

def copy_tree_files(source:Path,dest:Path,exclude_names=()):
    copied=[]
    if not source.exists(): return copied
    for p in sorted(source.rglob('*')):
        if not p.is_file(): continue
        rel=p.relative_to(source)
        if p.name in exclude_names or p.name.startswith('README-ADD-'): continue
        target=dest/rel
        target.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(p,target)
        copied.append(target)
    return copied

def make_zip(folder:Path,archive:Path,exclude_names=()):
    archive.parent.mkdir(parents=True,exist_ok=True)
    tmp=archive.with_suffix(archive.suffix+'.tmp')
    with zipfile.ZipFile(tmp,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for p in sorted(folder.rglob('*')):
            if not p.is_file() or p.name in exclude_names: continue
            rel=p.relative_to(folder).as_posix()
            info=zipfile.ZipInfo(rel,FIXED_ZIP_TIME)
            info.compress_type=zipfile.ZIP_DEFLATED
            info.external_attr=(0o100644 & 0xFFFF)<<16
            z.writestr(info,p.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    tmp.replace(archive)

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--skip-build',action='store_true',help='package existing dist outputs without running M3 build')
    ap.add_argument('--strict',action='store_true',help='return non-zero unless both deployment packages pass all release gates')
    args=ap.parse_args()
    cfg=json.loads(MANIFEST.read_text(encoding='utf-8'))
    if not args.skip_build:
        subprocess.run([sys.executable,str(ROOT/'tools/build.py')],cwd=ROOT,check=True)

    gas_src=ROOT/cfg['inputs']['gas_frontend']
    pwa_src=ROOT/cfg['inputs']['pwa_bundle']
    gas_backend=ROOT/cfg['inputs']['gas_backend_assets']
    pwa_assets=ROOT/cfg['inputs']['pwa_runtime_assets']
    if not gas_src.is_dir(): raise FileNotFoundError(f'Missing GAS frontend build: {gas_src}')
    if not pwa_src.is_file(): raise FileNotFoundError(f'Missing PWA bundle: {pwa_src}')

    gas_dir=ROOT/cfg['outputs']['gas_package_dir']
    pwa_dir=ROOT/cfg['outputs']['pwa_package_dir']
    marker_root=ROOT/'dist/deploy/.markers'
    owned_outputs=[
        (gas_dir,marker_root/'gas-package.json'),
        (pwa_dir,marker_root/'pwa-package.json'),
    ]
    preflight_owned_dirs(owned_outputs)
    for output_dir, marker_path in owned_outputs:
        reset_owned_dir(output_dir,marker_path)

    gas_files=copy_tree_files(gas_src,gas_dir,exclude_names=('.apotek-build-files.json',))
    gas_extra=copy_tree_files(gas_backend,gas_dir)
    gas_scripts=sorted(p.relative_to(gas_dir).as_posix() for p in gas_dir.rglob('*.gs'))
    gas_manifest=(gas_dir/'appsscript.json').is_file()
    gas_missing=[]
    if not gas_scripts: gas_missing.append('Backend GAS: minimal satu file .gs (misalnya Code.gs)')
    if not gas_manifest: gas_missing.append('appsscript.json')
    gas_ready=not gas_missing
    gas_meta={
      'package':'APOTEK SMART POS — Google Apps Script', 'package_type':'gas-project',
      'release_ready':gas_ready,'frontend_html_count':len([p for p in gas_files if p.suffix=='.html']),
      'backend_gs_files':gas_scripts,'has_appsscript_json':gas_manifest,
      'source_frontend':cfg['inputs']['gas_frontend'],'source_backend':cfg['inputs']['gas_backend_assets'],
      'missing_requirements':gas_missing,
      'warning':'Frontend HTML saja tidak cukup untuk deployment GAS. Backend aktif dan appsscript.json harus disertakan.' if not gas_ready else None
    }
    metadata_dir=ROOT/'dist/deploy/metadata'
    write_json(metadata_dir/'gas.json',gas_meta)

    # PWA static host expects the single-file bundle at the conventional index.html entry point.
    shutil.copy2(pwa_src,pwa_dir/'index.html')
    pwa_extra=copy_tree_files(pwa_assets,pwa_dir,exclude_names=('index.html',))
    pwa_required=['pwa-config.js','api-bridge.js']
    pwa_missing=[f'PWA runtime asset: {name}' for name in pwa_required if not (pwa_dir/name).is_file()]
    pwa_ready=not pwa_missing
    pwa_meta={
      'package':'APOTEK SMART POS — PWA static hosting','package_type':'pwa-static',
      'release_ready':pwa_ready,'entrypoint':'index.html','bundle_source':cfg['inputs']['pwa_bundle'],
      'runtime_assets':[p.relative_to(pwa_dir).as_posix() for p in pwa_extra],
      'required_runtime_assets':pwa_required,'missing_requirements':pwa_missing,
      'warning':'Bundle merujuk pwa-config.js dan api-bridge.js. Salin versi aktif ke deploy-assets/pwa/ sebelum deployment.' if not pwa_ready else None
    }
    write_json(metadata_dir/'pwa.json',pwa_meta)

    gas_archive=ROOT/cfg['outputs']['gas_archive']; pwa_archive=ROOT/cfg['outputs']['pwa_archive']
    # Archives contain deployable source files only; no reports, marker files, or README text.
    make_zip(gas_dir,gas_archive,exclude_names=(MARKER,'README-DEPLOYMENT.txt','DEPLOYMENT-METADATA.json'))
    make_zip(pwa_dir,pwa_archive,exclude_names=(MARKER,'README-DEPLOYMENT.txt','DEPLOYMENT-METADATA.json'))
    status={
      'builder':'tools/package-deployments.py','gas':gas_meta,'pwa':pwa_meta,
      'archives':{
        'gas':{'path':gas_archive.relative_to(ROOT).as_posix(),'sha256':sha256(gas_archive),'bytes':gas_archive.stat().st_size},
        'pwa':{'path':pwa_archive.relative_to(ROOT).as_posix(),'sha256':sha256(pwa_archive),'bytes':pwa_archive.stat().st_size}
      },
      'overall_release_ready':gas_ready and pwa_ready,
      'deployment_performed':False
    }
    status_path=ROOT/cfg['outputs']['status_report']; write_json(status_path,status)
    print('M4 dual packaging completed')
    print(f"  GAS package : {gas_archive.relative_to(ROOT)} ({'READY' if gas_ready else 'NOT READY'})")
    print(f"  PWA package : {pwa_archive.relative_to(ROOT)} ({'READY' if pwa_ready else 'NOT READY'})")
    print(f"  Status      : {status_path.relative_to(ROOT)}")
    if not gas_ready or not pwa_ready:
        print('\nRELEASE GATE WARNINGS:')
        for item in gas_missing+pwa_missing: print('  - '+item)
        print('  Packages are diagnostic/preview artifacts, not deployment-ready.')
        if args.strict: return 2
    return 0

if __name__=='__main__':
    try: sys.exit(main())
    except Exception as e:
        print(f'M4 PACKAGE FAILED: {e}',file=sys.stderr); sys.exit(1)
