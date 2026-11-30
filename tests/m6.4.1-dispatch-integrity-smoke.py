from pathlib import Path
import re,sys
root=Path(__file__).resolve().parents[1]
core=(root/'src/runtime/legacy-core/js_global_core.html').read_text(encoding='utf-8')
checks=[]
def check(label,ok):
 checks.append(bool(ok));print(f"[{'PASS' if ok else 'FAIL'}] {label}")
m=re.search(r'const\s+f\s*=\s*\{(.*?)\n\s*\};',core,re.S)
body=m.group(1) if m else ''
keys=['dashboard','produk','kategori','satuan','rak','supplier','users','rencana','pesanan','pembelian','returBeli','kasir','penjualan','returJual','stok','opname','kartuStok','laporan','profilApotek','pengaturan','backupRestore','printerStruk','auditLog','licenses','tenants','systemHealthDashboard','systemHealth','dataIntegrity','dataArchiving']
check('Core page dispatch map exists',bool(m))
missing=[k for k in keys if not re.search(r'\b'+re.escape(k)+r'\s*:\s*\(\)\s*=>',body)]
check('All 29 page renderers deferred through callbacks',not missing)
if missing: print('  Missing callback keys: '+', '.join(missing))
check('No eager renderProduk identifier in dispatch map',not re.search(r'\bproduk\s*:\s*renderProduk\b',body))
# Ensure page render is invoked only after awaited feature load.
page=core.find('const featureLoad=window.ApotekFeatureLoader?window.ApotekFeatureLoader.loadForPage(p):Promise.resolve();')
then=core.find('featureLoad.then(()=>{',page)
call=core.find('const result=f[p]();',then)
check('Renderer invocation remains after feature-load completion',page>=0 and then>page and call>then)
print(f"\nM6.4.1 dispatch integrity smoke: {sum(checks)} PASS, {len(checks)-sum(checks)} FAIL")
sys.exit(0 if all(checks) else 1)
