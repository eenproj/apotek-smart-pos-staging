APOTEK SMART POS — PWA runtime deployment inputs

PWA bundle Stage 8 memuat referensi relatif ke dua aset runtime berikut:
- pwa-config.js
- api-bridge.js

Tempatkan salinan AKTIF kedua file tersebut di folder ini sebelum deployment PWA.
Jangan gunakan versi bridge/config lama tanpa memeriksa kesesuaiannya dengan backend dan deployment aktif.

Aset pendukung PWA lain yang memang digunakan oleh deployment (misalnya manifest, service worker,
icon, atau file statis tambahan) dapat ditempatkan di sini dengan mempertahankan path relatifnya.
Packaging menyalin file yang tersedia; tidak membuat aset yang tidak disediakan.
