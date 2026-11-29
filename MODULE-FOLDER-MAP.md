# Peta Folder Domain/Sidebar — Stage 8

| Folder | Domain/fungsi | File Stage 8 |
|---|---|---|
| `src/app-shell/` | Entry HTML dan layout utama | `index.html`, `layout.html` |
| `src/styles/` | CSS global | `css_global.html` |
| `src/runtime/bootstrap/` | Inisialisasi dan runtime startup | `js_bootstrap.html`, `js_runtime_bootstrap.html` |
| `src/runtime/lifecycle/` | Lifecycle resource/listener | `js_lifecycle_manager.html` |
| `src/runtime/module-loader/` | Lazy feature loading | `js_feature_loader.html` |
| `src/runtime/monitoring/` | Performance monitor/adaptive profile | `js_performance_monitor.html` |
| `src/runtime/head/` | Script head/runtime head | `js_head.html` |
| `src/runtime/legacy-core/` | Core lama yang masih menjadi pusat dependensi | `js_global_core.html` |
| `src/shared/` | Helper bersama: formatting, dialog, DOM, tabel | `js_shared_*.html` |
| `src/features/dashboard/` | Dashboard | `js_dashboard.html` |
| `src/features/master-data/` | Master produk/barang | `js_master_data.html` |
| `src/features/procurement/` | Pengadaan/barang masuk | `js_procurement.html` |
| `src/features/cashier-sales/` | Kasir dan penjualan | `js_kasir_sales.html` |
| `src/features/inventory-stock/` | Persediaan dan stok | `js_inventory_stock.html` |
| `src/features/scanner-printer/` | Barcode scanner dan printer | `js_scanner_printer.html` |
| `src/features/users-access/` | Pengguna dan hak akses | `js_users_access.html` |
| `src/features/tenant-license/` | Manajemen toko/tenant dan lisensi | `js_tenant_license.html` |
| `src/features/reports-audit/` | Laporan dan audit | `js_reports_audit.html` |
| `src/features/profile-settings/` | Profil dan pengaturan | `js_profile_settings.html` |
| `src/features/account-access/password-reset/` | Reset password | `js_password_reset.html` |
| `src/features/system-health/` | System Health | `js_system_health.html`, `js_system_health_menu.html` |
| `src/features/data-integrity/` | Integritas data/repair | `js_integrity_engine.html` |

Catatan: pengelompokan ini adalah lokasi sumber di GitHub, bukan perubahan nama file partial yang diminta oleh `include()` GAS. Proses flatten/assembly dijadwalkan untuk M3.

## Alur build setelah M3

- Sumber utama: `src/` (folder domain/sidebar).
- Pemetaan nama output: `BUILD-MANIFEST.json`.
- Jalankan dari root repository: `python tools/build.py`.
- Keluaran GAS HTML datar: `dist/gas/`.
- Keluaran PWA satu file: `dist/pwa/index.bundle.html`.
- Verifikasi baseline awal: `python tools/build.py --verify-baseline`.

Assembler mempertahankan nama partial Stage 8 agar `include()` tidak perlu diubah.
