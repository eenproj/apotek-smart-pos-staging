# M4 — Dual Build Pipeline & Deployment Packaging

## Tujuan

M4 menambahkan dua paket deployment terpisah dari satu sumber `src/`:

1. **Google Apps Script**: frontend HTML datar yang kompatibel dengan `include()` ditambah backend GAS aktif yang disediakan pemilik repository.
2. **PWA static hosting**: bundle PWA disajikan sebagai `index.html` ditambah aset runtime relatif yang diperlukan.

M4 hanya membangun dan mengemas artefak. Tooling ini **tidak melakukan deploy/publish** ke Apps Script, GitHub Pages, atau hosting lain.

## Penting: dependency yang belum ada pada baseline M1–M3

Baseline Stage 8 yang dimigrasikan hanya membawa 33 file frontend HTML. Tidak ada `Code.gs` atau `appsscript.json`.
`js_bootstrap.html` juga mereferensikan `./pwa-config.js` dan `./api-bridge.js`, tetapi kedua file runtime itu tidak termasuk paket Stage 8 M1–M3.

Karena itu M4 membuat paket preview dan menandainya `NOT READY` sampai file aktif disediakan. Jangan memakai bridge/config lama hanya agar gate berubah hijau.

## Persiapan aset aktif

### Backend GAS

Salin seluruh file backend GAS aktif ke:

```text
deploy-assets/gas/
```

Minimal harus ada satu file `.gs` (misalnya `Code.gs`) dan `appsscript.json`. Pertahankan nama serta struktur file backend yang dipakai proyek aktif. Tooling akan menyalin semua file di folder tersebut ke paket GAS.

### Runtime PWA

Salin versi aktif file berikut ke:

```text
deploy-assets/pwa/pwa-config.js
deploy-assets/pwa/api-bridge.js
```

Tambahkan aset lain yang memang dipakai hosting PWA (misalnya manifest, service worker, icons) di folder yang sama dengan struktur relatif yang sesuai. Tooling tidak mengarang atau membuat file-file tersebut.

## Jalankan di Windows CMD

Dari root repository (folder yang berisi `BUILD-MANIFEST.json`):

```cmd
python tools\package-deployments.py
```

Perintah ini menjalankan M3 build terlebih dahulu, lalu menghasilkan dua paket ZIP dan status release.

Untuk memaksa gate agar command gagal jika ada dependency deployment yang belum tersedia:

```cmd
python tools\package-deployments.py --strict
```

Jika hanya ingin mengemas ulang output `dist/` yang sudah ada:

```cmd
python tools\package-deployments.py --skip-build
```

## Keluaran

```text
dist/deploy/
  gas/                         # hanya file proyek GAS (.gs, .html, appsscript.json)
  pwa/                         # hanya file static hosting (index.html + aset runtime)
  metadata/gas.json            # metadata paket GAS (tidak ikut ZIP)
  metadata/pwa.json            # metadata paket PWA (tidak ikut ZIP)
  DEPLOYMENT-STATUS.json
artifacts/
  apotek-smart-pos-gas-deployment.zip
  apotek-smart-pos-pwa-deployment.zip
```

PWA `index.html` merupakan salinan byte-identik dari `dist/pwa/index.bundle.html`.
Paket GAS berisi file HTML partial datar dengan nama Stage 8 yang asli. Arsip ZIP hanya memuat file deployment (HTML/GS/appsscript.json untuk GAS; aset statis untuk PWA), tanpa README, metadata, atau marker build.

## Validasi

```cmd
python tests\m4-package-smoke.py
```

Tes memeriksa 33 partial GAS, kesamaan PWA index/bundle, integritas ZIP dan checksum, serta memastikan kekurangan backend/runtime ditandai `NOT READY`.

Setelah aset aktif dimasukkan, jalankan kembali packager. Periksa:

```text
dist/deploy/DEPLOYMENT-STATUS.json
```

Deployment hanya boleh dilanjutkan jika `overall_release_ready` bernilai `true`, dan setiap paket memiliki `release_ready: true`.

## Alur deploy setelah gate READY

- **GAS**: buka paket `dist/deploy/gas/` dan pastikan semua `.gs`, `appsscript.json`, serta HTML partial benar. Deploy melalui workflow Apps Script/clasp milik proyek aktif. Jangan mengganti backend produksi tanpa review/diff dan backup.
- **PWA**: unggah seluruh isi `dist/deploy/pwa/` ke root hosting statis yang sama agar referensi `./pwa-config.js` dan `./api-bridge.js` valid. Jika menggunakan GitHub Pages, pastikan base path dan URL callback/API pada konfigurasi runtime cocok dengan repository/subpath deployment.

M4 tidak mengaktifkan deploy otomatis, tidak mengubah URL deployment, dan tidak mengubah backend aktif.
