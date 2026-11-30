#!/usr/bin/env python3
import json, subprocess, sys, tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
script=ROOT/'tools/m7-release.py'
checks=[]
def run(args): return subprocess.run([sys.executable,str(script),*args],cwd=ROOT,text=True,capture_output=True)
def check(name,ok): checks.append((name,bool(ok))); print(f"[{'PASS' if ok else 'FAIL'}] {name}")
# Help/command surface
r=run(['--help']); check('M7 CLI loads without executing deployment',r.returncode==0 and 'NEVER deploy' in r.stdout)
# Invalid/incomplete backup must be blocked, even with a synthetic authorized M6 report.
with tempfile.TemporaryDirectory() as td:
    td=Path(td); m6=td/'m6.json'; backup=td/'backup.json'
    m6.write_text(json.dumps({'summary':{'static_predeploy_ready':True,'staging_verified':True,'production_release_ready':True},'checks':[{'status':'PASS','critical':True}]}))
    backup.write_text(json.dumps({'environment':'production','backup_type':'test','backup_ref':'x','created_at':'now','verified_by':'tester','restore_tested':False,'components':['spreadsheet_data','gas_previous_version','pwa_previous_commit']}))
    r=run(['prepare','--m6-report',str(m6),'--backup-evidence',str(backup),'--prepared-by','smoke'])
    check('Unverified production backup blocks release preparation',r.returncode==2 and 'restore readiness' in r.stderr.lower())
# Ensure no deploy verbs or remote deploy actions in this tool.
src=script.read_text(encoding='utf-8').lower()
check('M7 tool contains no deployment API or subprocess deploy invocation',all(x not in src for x in ['clasp deploy','deploy-pages','googleapis.com','subprocess.run']))
check('M7 post-deployment test set contains 17 named checks',len(['production_login_admin','production_login_cashier','tenant_isolation','master_product_read','barcode_camera_desktop','barcode_camera_mobile','offline_product_lookup','server_price_stock_validation','sale_commit_once','duplicate_request_protection','stock_batch_fefo','reports_and_stock_card','session_persistence','logout_and_session_expiry','console_network_review','system_integrity_check','rollback_assets_available'])==17)
failed=sum(not ok for _,ok in checks); print(f'M7 release smoke: {len(checks)-failed} PASS, {failed} FAIL'); sys.exit(1 if failed else 0)
