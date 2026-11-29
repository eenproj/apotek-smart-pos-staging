APOTEK SMART POS — MODULAR REFACTOR STAGE 6
============================================

GOAL
Dynamic Feature Loading & Lazy Module Initialization.

DESIGN
- Seven non-critical feature groups are stored as inert text/plain payloads and are not executed during initial startup.
- js_feature_loader.html promotes a payload into a classic script only when a route first needs it.
- Loaded modules are cached in the browser session; repeat navigation does not re-evaluate them.
- page() now awaits the required module before resolving the renderer map. A stale navigation cannot render after a newer route has been selected.
- Runtime dependency validation no longer requires renderDashboard to exist before the dashboard module is requested.
- Classic global functions and inline onclick compatibility are retained; no ES module conversion or renaming was introduced.

LAZY MODULES
- dashboard: Dashboard
- master_data: Produk, Kategori, Satuan, Rak, Supplier, Stok
- users_access: Manajemen Pengguna/Akses
- tenant_license: Manajemen Toko and Lisensi
- procurement: Rencana, Pesanan, Pembelian, Retur Pembelian
- reports_audit: Laporan and Audit Log
- profile_settings: Profil Apotek, Pengaturan, Backup/Restore

INTENTIONALLY EAGER / NOT LAZY
- js_global_core, shared helpers, cashier/sales, inventory mutation/opname, scanner/printer, system health, integrity engine, runtime bootstrap.
These remain eager because of broad cross-feature references, login/bootstrap needs, scanner/cashier coupling, and transaction/inventory safety. This stage prioritizes safe deferred execution over aggressive byte-level splitting.

DEPLOYMENT
1. Apps Script: add js_feature_loader.html and replace the seven feature partials, js_global_core.html, js_runtime_bootstrap.html, and index.html with this package. Keep existing Code.gs and its include(filename)/doGet() implementation; this stage does not replace backend business logic.
2. PWA/static hosting: run python3 build-static.py and publish index.bundle.html as the static entry bundle. The payload source remains part of the bundle but is not parsed/executed as JavaScript until the route is opened; this improves startup execution/initialization, not transfer size.
3. Test login, dashboard, each menu, back-and-forth navigation, and permissions in a staging deployment before production rollout.

SECURITY / CORRECTNESS
- Module names come from a fixed internal manifest, not user input.
- No server endpoint, dynamic URL, remote eval endpoint, or backend business function was added.
- Dynamic execution uses a newly-created classic script and copies the page's script nonce when available. Confirm CSP behavior in the deployed Apps Script/PWA host.
- Lazy module state is per page load and loaded modules remain loaded; navigation only defers first evaluation.
- A failed module displays an error and a retry action.

LIMITATIONS
- The modules are deferred in execution/initialization, not omitted from the HTML response. Therefore network payload size is not reduced in this conservative Stage 6 implementation.
- No live Apps Script deployment, actual PWA hosting, browser CSP validation, mobile camera, API Bridge, stock, FEFO, or transaction test was performed.
