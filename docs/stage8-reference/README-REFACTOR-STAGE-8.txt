APOTEK SMART POS — MODULAR REFACTOR STAGE 8
Runtime Performance Monitoring & Adaptive Resource Management

BASELINE
- Dibangun dari paket Stage 7.
- Mempertahankan graph modul, pemuatan XLSX on-demand, Apps Script partial, dan static/PWA bundle.
- Tidak mengubah Code.gs, API Bridge, auth/session, kontrak server, transaksi, FEFO, batch, atau scanner.

PENGEMBANGAN
1. Runtime Performance Monitor (`js_performance_monitor.html`)
   - Mencatat waktu startup yang tersedia melalui Navigation Timing dan Paint Timing.
   - Mencatat durasi navigasi menu, pemuatan modul, dan pemuatan aset.
   - Mengamati Long Tasks dan Resource Timing bila browser mendukung PerformanceObserver.
   - Mengambil sampel heap memory hanya bila `performance.memory` tersedia.
   - Membatasi riwayat metrik menjadi 240 item dan sampel resource menjadi 100 item.
   - Data hanya disimpan di memori halaman; tidak dikirim ke server dan tidak memuat URL query/hash.
2. Adaptive Resource Management
   - Profil perangkat `constrained`, `balanced`, atau `high` berdasarkan saveData, effectiveType, deviceMemory, dan hardwareConcurrency.
   - Interval sampling adaptif: 60 detik pada perangkat/koneksi terbatas, 30 detik pada profil lain.
   - Sampling memori dilewati ketika tab tersembunyi.
   - `runWhenIdle()` menyediakan jalur tugas non-kritis saat idle, dengan fallback timer pada browser/perangkat yang tidak mendukungnya.
   - Tidak ada auto-unload untuk modul aktif dan tidak ada penundaan operasi transaksi/kasir.
3. Loader dan navigasi
   - Loader Stage 7 merekam durasi modul dan aset, termasuk status gagal.
   - `page()` merekam awal dan akhir navigasi serta kegagalan render/load.
   - API diagnostik tersedia melalui `window.ApotekPerformanceMonitor.snapshot()` dan `.profile()`.

PENGGUNAAN DIAGNOSTIK
- `ApotekPerformanceMonitor.snapshot()` mengembalikan metrik runtime, resource timing, profile, lifecycle stats, dan status loader.
- `ApotekPerformanceMonitor.profile()` menampilkan kelas kemampuan perangkat/koneksi.
- `ApotekPerformanceMonitor.clear()` menghapus buffer metrik lokal.
- Tidak ada telemetri jarak jauh atau pengumpulan data personal.

PENERAPAN
- Google Apps Script: salin semua partial Stage 8; gunakan `index.html` sebagai entry Index.
- Static/PWA: jalankan `python3 build-static.py`, lalu gunakan `index.bundle.html`.
- `js_performance_monitor.html` disertakan setelah lifecycle manager dan sebelum feature loader.

PENGUJIAN
- `node tests/stage7-loader-smoke.cjs` untuk regresi dependency graph dan XLSX.
- `node tests/stage8-performance-monitor-smoke.cjs` untuk API monitoring dan adaptive profile.
- `python3 build-static.py` untuk membangun bundle.
- Validasi statis tidak menggantikan deployment GAS dan pengujian browser nyata.
