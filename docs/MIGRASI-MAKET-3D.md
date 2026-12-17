# Migrasi Maket 3D: CSS 3D -> model Blender (v1.2.0 -> v1.4.0)

Dasar: `smart-fire-detector_lanjutan.zip` (v1.2.0). Proyek yang sama dikembangkan, bukan proyek baru.
Backup versi awal: `backup/smart-fire-detector-v1.2.0-asli.zip` (di paket serah-terima).

## 1. Fitur yang sudah ada sebelum perubahan (dicatat dari audit)

| Area | Fitur |
|---|---|
| Aplikasi | Dashboard, Monitoring (gauge, statistik, tabel datastream), Kontrol, Riwayat, Pengaturan, Tentang, tema gelap/terang, PWA + service worker, notifikasi + suara alarm |
| Data | `SFD.state` (satu sumber data), event bus `SFD.bus`, `blynk-api.js` (polling, timeout, backoff), `demo.js` (6 skenario), mode real / demo / offline / data tidak tersedia |
| Maket (`maket.js`) | Rotasi (drag, tombol, keyboard, inersia), zoom (tombol, cubit, Ctrl+roda, +/-), reset (tombol, dblclick, `0`), preset Atas/Isometrik/Depan, pilih komponen (klik / daftar), tooltip, panel detail (fungsi, pin, datastream, nilai), tur 5 langkah, simulasi alur (Demo saja), layer Label/Efek/X-ray, mini-view Dashboard, efek api/asap/air/alarm, abu-abu saat offline/nodata, lencana Demo, jeda animasi saat tab tersembunyi |

## 2. File yang diubah / ditambah

Diubah (perubahan kecil, terlacak ke permintaan):
- `js/maket.js`: pemilihan renderer, cabang GL pada kamera/pick/hover/pan/layer, error state + cadangan, hook baca-saja `SFD.maket.info()`. Fungsi CSS 3D lama (`box`, `bill`, `tag`, `build`) tidak dihapus: dipakai sebagai cadangan.
- `index.html`: dua elemen overlay (`#mk-load`, `#mk-err`) dan satu `<script>`.
- `css/maket.css`: blok baru di akhir file (mode GL, label, pesan).
- `service-worker.js`: `sfd-v1.2.0` -> `sfd-v1.4.0`, tambah `maket-gl.js`, `three-sfd.min.js`, `maket.glb` ke precache.
- `package.json` (versi, skrip, devDependency playwright), `js/utils.js` (string versi), `README.md`.

Tidak diubah: `state.js`, `blynk-api.js`, `demo.js`, `dashboard.js`, `app.js`, `controls.js`, `settings.js`, logika keselamatan ESP32, alur Blynk, struktur `window.SFD`, event bus.

Baru:
- `js/maket-gl.js` (adaptor renderer), `assets/models/maket.glb`, `assets/vendor/three-sfd.min.js` + `LICENSE-threejs.txt`
- `blender/` (`build_maket.py`, `make_textures.py`, `smart-fire-maket.blend`, `textures/`), `tools/vendor-three/`, `tests/`, `docs/`

## 3. Dependensi baru: three.js

Proyek belum punya renderer 3D (hanya Chart.js), jadi satu library diperlukan untuk memuat `.glb`. Alasan memilih three.js: standar de facto untuk glTF, mendukung PBR, bayangan, raycast.
Dampak: +622 KB (minified, tree-shaken: hanya kelas yang dipakai) dan +6,5 MB model; keduanya dimuat saat halaman Maket/Dashboard dibuka, bukan saat start, lalu di-cache service worker. Di-vendor lokal (tanpa CDN) seperti Chart.js. Sumber bundel: `tools/vendor-three/` (three 0.187.0, esbuild 0.28.2).

## 4. Rencana migrasi dan kompatibilitas

1. Backup, audit, catat fitur (bagian 1).
2. Bangun model di Blender, ekspor GLB dengan kontrak nama node (docstring `build_maket.py`).
3. Tambah `maket-gl.js` sebagai adaptor; `maket.js` tetap pemilik kamera/input/panel agar perilaku lama sama.
4. Kamera lama (`rot`, `tilt`, `zoom`) dipakai apa adanya: rot = azimut, tilt = elevasi, zoom = 1/jarak. Ditambah `tgt` (titik pandang) untuk terbang ke komponen dan zoom interior. Batas zoom GL 10x (CSS tetap 2,4x).
5. Data: renderer hanya menerima `{level, pump, alarm}` dan teks LCD yang diturunkan `render()` dari `SFD.state.data`. Tidak ada sumber data kedua, tidak ada perintah perangkat. Tes statis memastikan `maket*.js` tidak memanggil Blynk/fetch/WebSocket/storage.
6. Pembeda status tetap: nodata/offline = model abu-abu + banner "Status tidak dapat dipastikan" + nilai `--`; Demo = lencana "Data simulasi"; real = tanpa lencana.
7. Implementasi lama dihapus hanya jika pengganti terbukti jalan: pengganti jalan, tetapi implementasi lama dipertahankan sebagai cadangan otomatis bila WebGL/GLB gagal (diuji).

## 5. Perbandingan awal vs akhir

**Dipertahankan (perilaku sama, lulus tes):** seluruh isi tabel bagian 1 untuk area aplikasi dan data; rotasi, preset, reset, keyboard, zoom, pilih komponen, tooltip, panel detail, tur, simulasi (Demo saja), toggle Label/Efek/X-ray, mini-view, abu-abu saat offline/nodata, lencana Demo, daftar komponen + nilai live.

**Diperbaiki:**
- Visual: kubus CSS -> model Blender bermaterial PBR dan tekstur (kayu, sirap, kerikil, daun, kain).
- Zoom: 2,4x -> 10x; interior dan modul MQ-2 terbaca jelas. Atap memudar otomatis saat zoom ke rumah.
- Pemilihan: klik langsung pada geometri 3D (raycast), bukan hanya label.
- Ketahanan: kegagalan muat tidak lagi menghasilkan halaman kosong; ada pesan penyebab, cadangan, dan tombol *Coba lagi*.
- Offline PWA: model dan library ikut precache (cache `sfd-v1.4.0`).

**Diganti:** pembuatan adegan dari `<div>` CSS 3D -> render WebGL dari `maket.glb` (CSS 3D jadi cadangan). Label melayang dari billboard CSS -> overlay HTML yang diproyeksikan ke layar. Efek api/asap/air/alarm dari CSS -> sprite dan partikel WebGL.

**Ditambahkan (v1.4, disesuaikan dengan foto miniatur):** rumah triplek (fasad segilima, pintu lengkung dan jendela akrilik gelap, atap polos dengan celah laser-cut), MQ-2 Flying-Fish miring di dinding dalam dengan kabel ungu/abu, furnitur kecil opsional, tiang PVC putih + flame sensor (LED IR menjorok, kabel oranye/kuning) + lengan nozzle hitam panjang, mangkuk bening berisi pompa dan kerikil, selang transparan melengkung, pagar plastik karton bergerigi, papan alas dan kotak dasar berflute dengan LCD di panel depan, nampan triplek berisi kerikil sungai, semak boxwood artifisial (bola daun mengilap), cangkir hiasan, buzzer hitam di dinding rumah, bayangan, pan (Shift/klik kanan), tes Playwright 16 skenario, pipeline Blender yang bisa diulang.

## 6. Keterbatasan yang diketahui

- Model v1.4 mengikuti 5 foto miniatur, tetapi dimensi diperkirakan dari foto (bukan ukuran ukur). Cangkir, piring, dan patung dihapus (v1.4.1).
- Model naik menjadi ±6,5 MB (daun boxwood ±100 ribu segitiga). Jika terlalu berat di HP lama, kurangi jumlah daun di `boxwood()` pada `build_maket.py`.
- Tes memakai WebGL software (SwiftShader), jadi lambat (~8 menit) dan tidak mengukur FPS GPU nyata.
- Lucide dan Google Fonts dimuat dari CDN oleh `index.html` (kondisi awal, tidak diubah); di lingkungan tes tanpa internet muncul galat jaringan untuk keduanya, tidak terkait Maket.
- Buzzer tetap hanya indikasi level gas/api (firmware belum melaporkan V5), sama seperti sebelumnya.


## Revisi v1.4.1 (mengikuti foto miniatur terbaru)

- Tangga 3 anak tangga plastik karton putih di takik antara blok kiri (tiang/mangkuk) dan blok kanan (rumah/LCD), dengan kerikil di kaki tangga dan pagar di sisi takik.
- Fasad rumah terbuka: pintu lengkung dan jendela 2x2 dengan silang kayu; MQ-2 terlihat dari pintu; buzzer hitam menonjol ke depan di jendela.
- Atap dengan celah laser panjang dan tepi gosong.
- Tanaman boxwood lebih besar dan lebih mengilap, kerikil oval lebih besar.
- Lampu hangat interior dinaikkan agar MQ-2 terbaca. Ukuran GLB sekitar 6,7 MB.
