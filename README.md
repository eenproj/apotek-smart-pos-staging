# APOTEK SMART POS — M5 Overlay

Paket ini adalah **incremental overlay** untuk repository yang sudah menerapkan M4. Bukan pengganti seluruh repository.

## Isi
- `tools/validate-release.py` — orkestrator Automated Regression Validation & Release Readiness.
- `tests/m4-package-smoke.py` — dynamic M4 release-gate test; tidak memaksa status READY/NOT READY dan menghitung file HTML dari BUILD-MANIFEST.
- `M5-IMPLEMENTATION-GUIDE.md` — petunjuk instalasi dan penggunaan.
- `docs/` — laporan hasil validasi pada fixture yang dilengkapi aset aktif dari file sumber yang tersedia dalam percakapan.

## Pasang
Ekstrak, lalu salin `tools/`, `tests/`, dan dokumen ke root repository M4. Izinkan `tests/m4-package-smoke.py` ditimpa. Jangan hapus atau mengganti `src/`, `deploy-assets/`, backend `.gs`, `appsscript.json`, `pwa-config.js`, atau `api-bridge.js` aktif.

## Jalankan
```cmd
python tools\validate-release.py
```

Strict release gate:
```cmd
python tools\validate-release.py --strict-release
```

Lihat laporan terbaru di `dist/release/`.

**Catatan:** Laporan contoh di `docs/` bukan pengganti menjalankan validator pada working copy repository Anda. Hasil lokal akan mengikuti file aktual yang tersedia di sana.
