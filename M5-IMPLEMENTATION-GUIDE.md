# M5 — Automated Regression Validation & Release Readiness

## Tujuan
M5 menambahkan satu gerbang validasi sebelum rilis. Pemeriksaan mencakup integritas manifest sumber, pemetaan output GAS, graph `include()`, konsistensi bundle PWA, kontrak runtime bootstrap, sintaks JavaScript, smoke test Stage 7/8, kontrak API Bridge, konfigurasi `appsscript.json`, dan packaging M4.

## File baru/perubahan
- `tools/validate-release.py` — orkestrator validasi M5.
- `tests/m4-package-smoke.py` — diperbarui agar release gate GAS/PWA dinilai dari file aktual, bukan asumsi baseline kosong.
- `dist/release/M5-VALIDATION-REPORT.json` dan `.txt` — dibuat setiap eksekusi.

## Penerapan ke repository lokal
1. Backup/commit repository terlebih dahulu.
2. Ekstrak paket M5 overlay.
3. Salin folder `tools/`, `tests/`, dan file `M5-IMPLEMENTATION-GUIDE.md` ke root repository. Izinkan `tests/m4-package-smoke.py` ditimpa.
4. Jangan menghapus atau mengganti `src/`, `deploy-assets/gas/`, `deploy-assets/pwa/`, `Code.gs`, `appsscript.json`, `pwa-config.js`, atau `api-bridge.js` aktif.
5. Jalankan dari root repository:

```cmd
python tools\validate-release.py
```

Untuk mewajibkan rilis siap:

```cmd
python tools\validate-release.py --strict-release
```

Untuk validasi awal yang juga mewajibkan kesamaan byte-per-byte terhadap baseline Stage 8 (gunakan hanya sebelum perubahan fitur sumber):

```cmd
python tools\validate-release.py --verify-baseline
```

## Interpretasi hasil
- `PASS`: pemeriksaan tersebut benar-benar dijalankan dan lulus.
- `FAIL`: pemeriksaan dijalankan dan menemukan kesalahan.
- `BLOCKED`: aset wajib belum tersedia; ini bukan PASS.
- `SKIP`: alat yang diperlukan tidak tersedia; ini bukan PASS.
- `quality_score`: persentase pemeriksaan PASS dari pemeriksaan yang dapat dinilai (PASS + FAIL). BLOCKED/SKIP tetap ditampilkan terpisah dan tetap menghalangi `release_ready` jika kritis.
- `release_ready: true` hanya jika M4 menyatakan kedua paket siap dan semua pemeriksaan kritis M5 lulus.

## Perintah CMD
```cmd
python tools\validate-release.py
```
Laporan tersimpan di `dist/release/`.

## Batasan
M5 melakukan validasi statis, pemeriksaan sintaks Node.js, dan smoke test lokal. M5 tidak melakukan deploy GAS, publish GitHub Pages, menguji izin browser/kamera fisik, memanggil backend live, atau menguji transaksi end-to-end. Pengujian tersebut tetap harus dilakukan pada staging/produksi secara terkontrol.
