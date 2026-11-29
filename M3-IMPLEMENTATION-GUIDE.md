# Panduan Penerapan M3 ke Repository GitHub

## 1. Perbarui working copy lokal

Jika repository sudah di-clone di komputer, unduh paket `APOTEK_SMART_POS_GITHUB_MIGRATION_M3.zip`, ekstrak, lalu salin **isi folder paket** ke root working copy repository. Izinkan overwrite file yang diminta. Jangan membuat folder bersarang `APOTEK_SMART_POS_GITHUB_MIGRATION_M3/` di dalam repository.

Jika belum memiliki working copy:

```cmd
git clone URL_REPOSITORY_ANDA
```

Ekstrak isi paket ke folder hasil clone.

## 2. Jalankan build dan verifikasi awal (Windows CMD)

Buka CMD pada root repository (folder yang berisi `BUILD-MANIFEST.json`), kemudian:

```cmd
python tools\build.py --verify-baseline
```

Perintah ini memverifikasi checksum 33 file sumber terhadap baseline M1/M2 dan membandingkan hasil bundle dengan bundle Stage 8. Setelah Anda mulai mengedit source `src/`, flag ini memang dapat gagal pada file yang telah berubah. Untuk build normal selanjutnya, gunakan:

```cmd
python tools\build.py
```

## 3. Jalankan smoke test

```cmd
python tests\m3-build-smoke.py
```

Python diperlukan. Node.js diperlukan untuk menjalankan dua smoke test JavaScript Stage 7/8; jika Node.js tidak tersedia, test tersebut akan dilewati dan dilaporkan.

## 4. Periksa keluaran

- `dist\gas\` — 33 file HTML datar dengan nama partial Stage 8.
- `dist\pwa\index.bundle.html` — bundle PWA satu file.

`dist/gas/` hanya frontend HTML; jangan menganggapnya sebagai proyek GAS lengkap karena `Code.gs` tidak termasuk dalam input Stage 8 migrasi ini. Pertahankan backend GAS yang saat ini digunakan.

## 5. Commit dan push

```cmd
git status
git add BUILD-MANIFEST.json README.md MODULE-FOLDER-MAP.md M3-VALIDATION-REPORT.txt tools tests dist
git commit -m "Add M3 source assembler and build manifest"
git push origin main
```

Sesuaikan `main` jika branch utama repository berbeda.

## 6. Alur kerja setelah M3

Edit file di `src/`, bukan `dist/` atau `compat/`. Jika menambah partial, daftarkan pasangan source/output di `BUILD-MANIFEST.json`. Jalankan build, periksa hasil, test, lalu commit perubahan source dan hasil build.
