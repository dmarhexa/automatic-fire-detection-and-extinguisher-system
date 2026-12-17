# Smart Fire Detector — Dashboard PWA

Dashboard web dan aplikasi PWA untuk memantau dan mengendalikan **Automatic Fire Detection and Extinguisher System** berbasis ESP32 yang terhubung ke Blynk IoT.
Kelompok 6 · UIN Salatiga · Teknologi Informasi.

> **Penting.** Website hanya membaca dan mengirim data lewat Blynk HTTP API. Seluruh logika deteksi kebakaran, pengambilan keputusan, dan aktivasi pompa otomatis tetap dijalankan oleh ESP32. Website tidak menggantikan atau mengintervensi logika keselamatan tersebut.

---

## 1. Deskripsi

Aplikasi satu halaman (HTML + CSS + JavaScript murni) dengan enam halaman: Dashboard, Monitoring, Kontrol, Riwayat, Pengaturan, dan Tentang. Dapat dipasang di Android sebagai PWA dan memiliki **Mode Demo** untuk presentasi saat ESP32 tidak aktif.

## 2. Tujuan dan fitur

- Memantau gas MQ-2 (gauge, grafik 5 menit, nilai tertinggi/terendah/terakhir/rata-rata).
- Status keamanan tiga tingkat: **AMAN**, **ADA GAS**, **ADA API** (prioritas: api, gas, aman), ditambah **PERANGKAT OFFLINE** dan **DATA TIDAK TERSEDIA**. Status AMAN tidak pernah ditampilkan jika perangkat offline atau data sudah kedaluwarsa.
- Status sensor api, pompa, alarm gas, buzzer, dan koneksi perangkat (latensi, waktu pembaruan).
- Kontrol manual pompa (V0) dan buzzer (V5) dengan konfirmasi sebelum menyalakan. Hasil perintah dibaca ulang dari status aktual perangkat.
- Riwayat aktivitas (LocalStorage) dengan filter, pencarian, dan hapus.
- Notifikasi browser dan suara alarm (Web Audio) dengan deteksi perubahan status dan cooldown.
- Mode gelap/terang, animasi halus, `prefers-reduced-motion`, responsif (ponsel, tablet, desktop).
- PWA: dapat dipasang, cache file statis, fallback offline, menampilkan data terakhir dengan label waktu.

## 3. Teknologi

HTML5, CSS3, JavaScript ES6+ tanpa framework · Chart.js 4.6.1 (disertakan lokal di `assets/vendor/`, lisensi MIT) · Lucide Icons dan Google Fonts Poppins (dimuat dari CDN) · Blynk HTTP API · LocalStorage · Web Notifications API · Web Audio API · Service Worker · Web App Manifest.

## 4. Struktur folder

```
smart-fire-detector/
├── index.html
├── manifest.json
├── service-worker.js
├── package.json
├── README.md
├── assets/
│   ├── icons/            icon-192.png, icon-512.png, favicon.svg
│   ├── models/           maket.glb (model 3D hasil Blender)
│   └── vendor/           chart.umd.min.js, three-sfd.min.js (+ lisensi)
├── css/                  style.css, responsive.css, animations.css
├── js/
│   ├── utils.js          konfigurasi, event bus, helper DOM, toast, modal
│   ├── storage.js        pembungkus LocalStorage
│   ├── state.js          sumber kebenaran data + status + deteksi perubahan
│   ├── blynk-api.js      polling, timeout, backoff, kirim perintah
│   ├── demo.js           simulasi perangkat
│   ├── notifications.js  suara alarm, notifikasi, panel header
│   ├── history.js        log aktivitas + halaman Riwayat
│   ├── charts.js         grafik Chart.js
│   ├── monitoring.js     gauge, statistik, tabel datastream
│   ├── maket-gl.js       renderer WebGL model Blender (three.js)
│   ├── maket.js          Maket 3D: kamera, input, panel, tur, simulasi (+ cadangan CSS 3D)
│   ├── dashboard.js      kartu-kartu dashboard
│   ├── controls.js       kontrol manual
│   ├── settings.js       halaman Pengaturan
│   └── app.js            navigasi, tema, PWA, inisialisasi
├── blender/              build_maket.py, make_textures.py, smart-fire-maket.blend, textures/
├── tools/vendor-three/   sumber bundel three.js (esbuild)
├── tests/                maket.test.js (Playwright), screenshots/, hasil-tes.txt
├── docs/                 MIGRASI-MAKET-3D.md (backup, rencana, perbandingan)
├── serverless/api.js     contoh proxy serverless (Vercel)
└── scripts/build-www.js  menyalin file statis ke www/ untuk Capacitor
```

## 5. Persyaratan

- Browser modern (Chrome/Edge/Firefox/Safari terbaru).
- Koneksi internet untuk memuat font dan ikon dari CDN serta berkomunikasi dengan Blynk.
- Node.js 18+ hanya jika ingin memakai `npm start` atau membuat APK.
- Untuk PWA dan service worker: alamat harus **HTTPS** (atau `localhost`).

## 6. Menjalankan secara lokal

Service worker tidak bekerja jika file dibuka langsung (`file://`). Jalankan server lokal:

```bash
cd smart-fire-detector
npm start                      # membuka http://localhost:8080 (memakai npx serve)
# atau tanpa Node:
python3 -m http.server 8080
```

Buka `http://localhost:8080`. Tanpa token, aplikasi menampilkan **DATA TIDAK TERSEDIA** dengan tombol menuju Pengaturan atau Mode Demo.

## 7. Menghubungkan Blynk

Datastream yang dipakai (semua tipe Integer, buat di **Developer Zone → Templates → Datastreams**):

| Pin | Fungsi | Operasi |
|---|---|---|
| V0 | Switch pompa manual | Read/Write |
| V1 | Nilai gas MQ-2 (0–4095) | Read |
| V2 | Status flame sensor (1 = api) | Read |
| V3 | Status pompa (1 = ON) | Read |
| V4 | Status alarm gas (1 = aktif) | Read |
| V5 | Switch buzzer manual | Read/Write |

Jika **V5 belum dibuat**, aplikasi tetap berjalan: ia membaca V0–V4 saja, menandai buzzer sebagai "tidak tersedia", dan menonaktifkan tombol buzzer.

## 8. Mendapatkan Auth Token

1. Login ke Blynk Console (blynk.cloud).
2. Buka **Devices**.
3. Pilih perangkat ESP32 Anda.
4. Masuk ke **Device Info**.
5. Salin **Auth Token**.

## 9. Mengisi token di Settings

Buka **Pengaturan → Koneksi Blynk**, pilih "Langsung ke Blynk", tempel token, pilih server (`blynk.cloud` atau `sgp1.blynk.cloud`, samakan dengan alamat Blynk Console Anda), atur interval polling (1–60 detik, default 2), lalu **Simpan**. Token disimpan di LocalStorage perangkat ini, ditampilkan tersamarkan, dan tidak pernah ditulis ke log maupun console.

## 10. Penjelasan Virtual Pin

- **V0 (tulis):** aplikasi mengirim `1` atau `0`. ESP32 membatasi pompa maksimal 30 detik menyala, lalu istirahat 10 detik. Perintah OFF tidak mematikan pompa jika sistem otomatis sedang memadamkan api.
- **V1–V4 (baca):** data dari ESP32. Alarm gas aktual selalu dari **V4**, bukan disimpulkan dari angka V1.
- **V5 (tulis):** buzzer manual. Firmware ESP32 harus membaca V5 (lihat bagian *Catatan kompatibilitas firmware*).

## 11. Menguji koneksi

**Pengaturan → Uji koneksi** memanggil `isHardwareConnected` dan membaca semua pin, lalu menampilkan status ESP32, latensi, dan nilai yang terbaca tanpa menyimpan konfigurasi. Pesan error dibedakan: token ditolak, timeout, server bermasalah, datastream tidak ada, atau jaringan/CORS.

## 12. Mode Demo

Aktifkan dari **Pengaturan → Aktifkan Mode Demo** atau tombol "Coba Mode Demo" di dashboard. Label **MODE DEMO** selalu terlihat. Tidak memakai token dan tidak mengirim request ke perangkat nyata. Skenario: Normal, Gas meningkat, Gas berbahaya, Api terdeteksi (pompa otomatis menyala), Pemulihan, Offline. Kontrol manual hanya memengaruhi simulasi. Riwayat demo dipisahkan dari riwayat perangkat nyata. Tombol "Kembali ke perangkat nyata" tersedia di banner.

## 13. Memasang PWA di Android

1. Deploy ke alamat HTTPS (bagian 14).
2. Buka di Chrome Android.
3. Ketuk tombol **Install aplikasi** (di sidebar/menu/halaman Tentang) atau menu ⋮ → **Tambahkan ke layar utama**.

## 14. Deploy

Gunakan hosting statis HTTPS: **Vercel**, **Netlify**, atau **Cloudflare Pages**. Tidak ada langkah build; publikasikan isi folder ini (root `index.html`).

**Batasan CORS.** Browser hanya mengizinkan website memanggil API domain lain jika server API mengirim header CORS. Jika uji koneksi gagal dengan pesan jaringan/CORS padahal internet normal, gunakan proxy (bagian 15). Perilaku CORS endpoint Blynk tidak dapat saya verifikasi dari lingkungan pengembangan ini, jadi uji dengan token Anda sendiri.

## 15. Proxy serverless untuk CORS (opsional, lebih aman)

`serverless/api.js` adalah fungsi Vercel kecil. Token disimpan di environment variable server, bukan di browser.

1. Salin file ini ke `api/blynk.js` di proyek yang di-deploy ke Vercel.
2. Atur environment variable: `BLYNK_TOKEN`, `BLYNK_SERVER` (opsional), `ALLOWED_ORIGINS` (daftar origin dipisah koma, mis. `https://situs-kamu.vercel.app`).
3. Di Pengaturan pilih **Lewat proxy serverless**, isi `https://situs-kamu.vercel.app/api/blynk`.

Yang diteruskan hanya: `hw` (isHardwareConnected), `get` (pin v0–v5), dan `set` (hanya **V0** dan **V5**, nilai **0 atau 1**). Tidak ada endpoint bebas. Service worker tidak pernah men-cache jalur `/api/`.

**Batasan jujur:** pemeriksaan `Origin` hanya melindungi dari halaman web lain. Klien non-browser dapat memalsukan header tersebut, dan proxy ini tidak punya autentikasi pengguna maupun pembatasan laju. Proxy ini tidak menyelesaikan seluruh risiko keamanan tanpa konfigurasi deployment yang benar. Siapa pun yang dapat memanggil proxy dapat mengaktifkan pompa dan buzzer.

## 16. Keamanan

- Token tidak ada di source code, tidak masuk log/console/URL yang dibagikan, dan tidak masuk Cache Storage.
- Permintaan memakai `credentials: omit`, `referrerPolicy: no-referrer`, `cache: no-store`.
- Data ditampilkan dengan `textContent` (tanpa `innerHTML`) sehingga aman dari injeksi.
- Hanya satu permintaan polling berjalan pada satu waktu, dengan timeout 8 detik dan exponential backoff (maks. 30 detik).
- Perintah hanya V0/V5 bernilai 0/1; tombol dinonaktifkan jika data kedaluwarsa atau perangkat offline.
- **Jangan mempublikasikan website dengan token Blynk tertanam.** Siapa pun yang memperoleh token dapat mengirim perintah ke perangkat, termasuk mengaktifkan pompa. Jika token pernah bocor, buat ulang token di Blynk Console.

## 17. Troubleshooting

| Gejala | Penyebab dan solusi |
|---|---|
| "Token Blynk ditolak" | Token salah atau sudah dibuat ulang. Salin ulang dari Device Info. |
| "Tidak dapat menghubungi server… CORS" | Internet putus, server salah, atau CORS diblokir. Pakai proxy (bagian 15). |
| "Datastream tidak dikenali" | Pastikan V0–V4 sudah dibuat di template (V5 opsional). |
| PERANGKAT OFFLINE | ESP32 tidak terhubung ke Blynk. Cek daya dan WiFi 2,4 GHz. |
| DATA TIDAK TERSEDIA | Data lebih tua dari 3× interval + 4 detik (minimal 8 detik) atau polling gagal. |
| Ikon tidak muncul | Lucide dimuat dari `unpkg.com`. Jika jaringan memblokirnya, ikon kosong tetapi fungsi tetap jalan. Muat sekali saat online agar ter-cache. |
| Suara alarm tidak bunyi | Browser butuh satu interaksi (ketuk halaman) sebelum audio boleh diputar. |
| Tombol install tidak muncul | Butuh HTTPS dan belum terpasang. Gunakan menu browser → Tambahkan ke layar utama. |
| Perubahan kode tidak terlihat | Service worker meng-cache file. Naikkan `VERSION` di `service-worker.js` atau Clear site data. |

## 18. Catatan kompatibilitas firmware

Aplikasi mengikuti spesifikasi proyek, yang berbeda dari firmware yang sudah dibuat sebelumnya pada dua hal. Sesuaikan salah satunya:

1. **Ambang gas.** Gauge dan grafik memakai 280 (waspada) dan 350 (alarm) sesuai spesifikasi (`GAS_WASPADA`, `GAS_ALARM` di `js/utils.js`). Firmware contoh memakai 2000 (aktif) dan 1700 (nonaktif). Status alarm di aplikasi tetap dari V4, jadi keselamatan tidak terpengaruh, tetapi warna gauge dan penanda grafik hanya akurat jika angkanya disamakan. Ubah konstanta di `js/utils.js` atau di firmware.
2. **Buzzer manual (V5).** Firmware contoh belum membaca V5 dan belum punya batas otomatis mati 60 detik. Tombol buzzer akan mengirim V5, tetapi tidak ada efek sampai firmware menambahkan `BLYNK_WRITE(V5)`.

## 19. Panduan pengujian

Hasil yang dilaporkan dibedakan menjadi tiga jenis.

**A. Pengujian simulasi (Mode Demo)** — dijalankan otomatis dengan Chrome headless: dashboard dimuat, Mode Demo, nilai gas berubah, status AMAN/GAS/API, prioritas api, animasi, grafik dan statistik, riwayat tersimpan, filter dan pencarian, hapus dengan konfirmasi, kontrol manual demo, simpan pengaturan, validasi, token tersamarkan, dark mode, navigasi mobile, tanpa overflow horizontal, reduced motion.

**B. Pengujian integrasi Blynk** — dijalankan terhadap **Blynk tiruan** (permintaan ke `blynk.cloud/external/api/*` dicegat dan dijawab oleh skrip uji). Ini menguji format permintaan, parsing, status, error token, koneksi putus (backoff dan data kedaluwarsa), pemulihan otomatis, fallback tanpa V5, perintah V0 beserta konfirmasi V3, dan mode proxy. Ini **bukan** pengujian terhadap server Blynk asli.

**C. Pengujian perangkat ESP32 fisik** — **belum dilakukan.** Lakukan sendiri: isi token asli, jalankan Uji koneksi, ubah nilai sensor (dekatkan api kecil dengan aman), dan pastikan pompa merespons perintah V0.

Pengujian manual PWA: buka lewat HTTPS, pasang di layar utama, matikan internet, buka ulang (harus tetap tampil, dengan banner "Tidak ada koneksi internet" dan label waktu data terakhir).

## 20. Membuat APK Android dengan Capacitor

Panduan ini mengikuti struktur proyek ini (`npm run build` menyalin file statis ke `www/`). Belum diuji di lingkungan pengembangan ini.

```bash
# 1. Instal Node.js 18+ (nodejs.org), lalu di folder proyek:
npm init -y                    # lewati jika package.json sudah ada
npm install @capacitor/core @capacitor/cli @capacitor/android

# 2. Inisialisasi Capacitor, webDir = www
npx cap init "Smart Fire Detector" id.ac.uinsalatiga.smartfire --web-dir www

# 3. Build file statis dan tambahkan platform Android
npm run build
npx cap add android

# 4. Sinkronkan setiap kali file web berubah
npm run build && npx cap sync android

# 5. Buka di Android Studio
npx cap open android
```

Di Android Studio: tunggu Gradle sync, lalu **Build → Build Bundle(s) / APK(s) → Build APK(s)**. APK ada di `android/app/build/outputs/apk/debug/`. Untuk rilis, gunakan **Generate Signed Bundle / APK**.

Catatan untuk APK:
- WebView Capacitor memakai origin `https://localhost`. Jika Blynk tidak mengizinkan origin itu lewat CORS, gunakan mode proxy dan tambahkan `https://localhost` ke `ALLOWED_ORIGINS`.
- Notification API di WebView Android tidak setara dengan Chrome; notifikasi di APK memerlukan plugin Capacitor (di luar cakupan proyek ini).
- Service worker tidak diperlukan di APK (file sudah ada di dalam aplikasi).

## 21. Disclaimer keselamatan

Smart Fire Detector merupakan prototipe sistem monitoring dan pemadam kebakaran otomatis berbasis IoT untuk keperluan penelitian dan pembelajaran. Sistem ini bukan pengganti detektor kebakaran maupun alat pemadam kebakaran bersertifikat.
## 22. Arsitektur 3D (Maket) interaktif

Halaman **Maket 3D** (`#/maket`) menampilkan model 3D sebenarnya yang dibuat di Blender (`blender/smart-fire-maket.blend`, diekspor ke `assets/models/maket.glb`): rumah triplek berpintu lengkung dengan sensor gas MQ-2 (modul Flying-Fish) menempel di dinding dalam, tiang PVC putih dengan modul flame sensor dan lengan nozzle hitam, mangkuk bening berisi pompa dan kerikil, selang transparan melengkung, pagar plastik karton putih bergerigi, nampan kerikil sungai, semak boxwood artifisial, cangkir hiasan, LCD di panel depan, dan buzzer hitam di dinding rumah. Bentuk dan tata letak mengikuti foto miniatur fisik; semua bahan PBR bertekstur. Kartu mini-view juga ada di Dashboard. Renderer: three.js yang di-vendor lokal (`assets/vendor/three-sfd.min.js`, dimuat saat halaman Maket/Dashboard dibuka; tanpa CDN, tersimpan oleh service worker sehingga tetap jalan offline).

Jika WebGL atau file GLB gagal dimuat, halaman menampilkan **pesan error yang menyebut penyebabnya** (WebGL tidak ada / pustaka tidak terunduh / model rusak) dengan tombol *Coba lagi*, dan memakai adegan CSS 3D lama sebagai cadangan, bukan halaman kosong.

Interaksi:
- **Kamera**: geser untuk memutar (ada inersia ringan, dimatikan saat reduced-motion), Shift+geser atau klik kanan+geser menggeser titik pandang, cubit atau Ctrl+roda untuk zoom (hingga 10x: interior rumah dan modul MQ-2 terlihat jelas; atap memudar otomatis saat zoom ke rumah), tombol putar/zoom, preset Atas/Isometrik/Depan, klik dua kali atau Reset untuk kembali. Keyboard: panah memutar/memiringkan, +/- zoom, 0 reset, Esc batal. Di layar sentuh, geser vertikal tetap menggulir halaman.
- **Komponen**: hover menampilkan tooltip; klik komponen atau daftar di samping menerbangkan kamera ke sana dan membuka detail (fungsi, pin ESP32, datastream, nilai live).
- **Tur**: 5 langkah berurutan (gas, api, buzzer, LCD, pompa).
- **Layer**: Label, Efek (api, asap, air, alarm), X-ray (atap dan dinding transparan untuk melihat sensor di dalam rumah kayu).
- **Simulasi alur**: hanya aktif di Mode Demo. Memicu skenario api lalu pemulihan pada data simulasi; tidak pernah menyentuh perangkat nyata.

Aturan: halaman ini hanya membaca `SFD.state` dan tidak mengirim perintah. OFFLINE atau DATA TIDAK TERSEDIA membuat maket abu-abu; Mode Demo diberi lencana "Data simulasi". Posisi komponen berasal dari model GLB (titik `anchor_*`) dan objek `PARTS` di `js/maket.js` (perkiraan dari video maket, bukan skala ukur; bentuk model disesuaikan dengan 5 foto miniatur; interior rumah kosong seperti aslinya kecuali furnitur kecil opsional: set `SHOW_FURNITURE = False` di `blender/build_maket.py` untuk mengosongkannya). Buzzer hanya indikasi mengikuti level gas/api karena firmware belum melaporkan V5. Animasi dijeda saat tab tidak terlihat.

## 23. Membangun ulang model 3D dan menjalankan tes

```bash
pip install bpy numpy pillow                  # Blender sebagai modul Python (Python 3.13)
npm run build:model                           # tekstur -> .blend + maket.glb
npm run build:three                           # opsional: bangun ulang bundel three.js
npm install && npx playwright install chromium
npm run test:e2e                              # 16 tes + screenshot ke tests/screenshots/
```

Kontrak antara model dan JavaScript (nama node, properti `part`, titik efek) ada di docstring `blender/build_maket.py`. Perbandingan lengkap dengan versi sebelumnya: `docs/MIGRASI-MAKET-3D.md`.
