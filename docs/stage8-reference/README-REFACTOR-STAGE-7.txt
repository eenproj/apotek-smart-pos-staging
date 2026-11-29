APOTEK SMART POS — MODULAR REFACTOR STAGE 7
Dependency-Aware Module Graph & On-Demand Asset Optimization

BASELINE
- Dibangun dari paket Stage 6.
- Mempertahankan Apps Script partial HTML dan static/PWA build.
- Tidak mengubah Code.gs, API Bridge, auth/session, transaksi, FEFO, batch, scanner, atau server data contract.

PENGEMBANGAN
1. Dependency-aware module graph
   - js_feature_loader.html dinaikkan ke version 2.
   - Graph eksplisit: core (eager), shared (eager -> core), dan tujuh feature modules.
   - procurement memiliki dependensi master_data; dependensi diselesaikan secara topological sebelum modul dimasukkan.
   - Ada deteksi dependency cycle, state READY/LOADING/FAILED, dan deduplikasi pemuatan bersamaan.
   - Route/menu mapping Stage 6 dipertahankan.
2. On-demand asset manager
   - XLSX 0.18.5 tidak lagi dimuat pada startup di js_bootstrap.html.
   - Asset XLSX dimuat satu kali saat pengguna benar-benar melakukan operasi Excel: ekspor produk, impor produk, template stok awal, impor stok awal, template stok opname, atau impor stok opname.
   - Status asset terpapar melalui ApotekFeatureLoader.status().
   - Ekspor produk mempertahankan fallback CSV jika CDN XLSX tidak tersedia.
3. Asset startup yang tetap eager
   - Tailwind CDN tetap eager karena utility class digunakan lintas halaman.
   - pwa-config.js dan api-bridge.js tetap eager karena diperlukan pada bootstrap dan autentikasi.
   - Kamera Html5Qrcode tetap menggunakan mekanisme pemuatan sesuai kebutuhan yang telah ada.

DEPENDENCY GRAPH
core [eager]
  └── shared [eager]
      ├── dashboard
      ├── master_data
      │    └── procurement
      ├── users_access
      ├── tenant_license
      ├── reports_audit
      └── profile_settings

Catatan: core/shared adalah node prasyarat yang telah dimuat statis, bukan payload yang dipindah ke lazy loading.

PENERAPAN
- Google Apps Script: salin seluruh partial dari paket ini ke project; gunakan index.html sebagai entry Index.
- Static/PWA: jalankan `python3 build-static.py`, lalu gunakan index.bundle.html sesuai entry point hosting.
- Pastikan api-bridge.js dan pwa-config.js tersedia pada lokasi relatif yang sesuai untuk static/PWA.

VALIDASI LOKAL
- Jalankan `node tests/stage7-loader-smoke.cjs` untuk smoke test dependency graph dan pemuatan asset (menggunakan DOM stub).
- Jalankan `python3 build-static.py` untuk membangun ulang bundle.
- Validasi ini bukan pengganti pengujian browser nyata atau deployment GAS.
