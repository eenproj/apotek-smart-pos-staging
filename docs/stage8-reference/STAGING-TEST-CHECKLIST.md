# APOTEK SMART POS — Staging Functional Verification Checklist

**Aturan:** gunakan tenant dan akun uji, bukan data transaksi apotek produksi. Catat bukti/screenshot/log tanpa password, token, atau data pasien. Jalankan transaksi bernilai kecil yang memang ditujukan untuk staging.

| ID | Pengujian | Kriteria lulus | Status |
|---|---|---|---|
| 1 | Login Admin | Login, role, dan menu sesuai hak akses | PASS/FAIL |
| 2 | Login Kasir | Login dan pembatasan menu sesuai role | PASS/FAIL |
| 3 | Isolasi tenant | Tenant A tidak dapat membaca/mengubah data tenant B | PASS/FAIL |
| 4 | Master produk | Pencarian dan detail produk sesuai data staging | PASS/FAIL |
| 5 | Kamera desktop | Izin kamera, fokus, decode barcode, hasil masuk ke alur kasir | PASS/FAIL |
| 6 | Kamera smartphone | Android/iOS; kamera aktif dan pemindaian konsisten | PASS/FAIL |
| 7 | Offline lookup | Produk cache dapat ditemukan; status belum diverifikasi ditampilkan jelas | PASS/FAIL |
| 8 | Server price/stock validation | Harga dan stok direkonsiliasi ke server sebelum commit | PASS/FAIL |
| 9 | Commit penjualan | Satu permintaan menghasilkan tepat satu transaksi | PASS/FAIL |
| 10 | Duplicate request | Retry/late response tidak membuat transaksi ganda | PASS/FAIL |
| 11 | Batch & FEFO | Batch yang dipilih sesuai FEFO dan stok batch berkurang tepat | PASS/FAIL |
| 12 | Laporan/kartu stok | Mutasi transaksi terlihat konsisten pada laporan dan kartu stok | PASS/FAIL |
| 13 | Persistensi sesi | Perilaku sesi sesuai kebijakan expiry setelah reload/reopen | PASS/FAIL |
| 14 | Logout/expiry | Token/sesi tidak dapat digunakan setelah logout/expiry | PASS/FAIL |
| 15 | Console/network | Tidak ada error kritis, request gagal tersembunyi, atau kebocoran secret | PASS/FAIL |
| 16 | Rollback | Paket sebelumnya tersedia dan prosedur rollback dipahami | PASS/FAIL |

## Kriteria keputusan
- Semua 16 kasus harus PASS untuk membuka production release gate.
- Satu FAIL/BLOCKED berarti jangan lanjut ke produksi.
- Catat versi commit, URL staging, browser/perangkat, waktu uji, tester, dan referensi bukti.
- Jangan menyimpan password, access token, refresh token, atau data pasien di berkas bukti.
