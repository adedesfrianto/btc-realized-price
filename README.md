# Bitcoin: harga vs realized price

Halaman web statis yang membandingkan harga Bitcoin dengan **realized price** (rata-rata harga beli pemegang, dihitung dari harga saat tiap koin terakhir berpindah on-chain) dan **MVRV**. Semua datanya dari API gratis, dengan cek silang ke sumber kedua.

Isi halaman:

- Angka terbaru: harga, realized price beserta perubahannya dalam 30 hari, MVRV, dan jarak harga ke realized price.
- Posisi dibanding riwayat: persentil MVRV (4 tahun dan semua riwayat), perubahan harga 7 dan 30 hari, jarak dari harga tertinggi, rentang harga 1 tahun.
- Grafik harga vs realized price, dengan arsiran pada periode harga di bawah realized price dan penanda halving yang bisa dimatikan.
- Statistik realized price: terbaru, perubahan 1, 7, dan 30 hari beserta nilai sebelumnya, persentil, nilai tertinggi, rentang 1 tahun, dan jumlah titik data.
- Grafik MVRV dengan garis acuan di 1; di skala linear sumbunya dipotong di 10 karena MVRV awal data (Juli 2010) sampai sekitar 146.
- Realized cap (market cap / MVRV) dan grafik MVRV Z-Score, dengan simpangan baku market cap yang dihitung bertahap supaya tidak memakai data masa depan.
- Cek silang ke BGeometrics: rata-rata dan maksimum selisih dalam rentang yang dipilih.
- Rentang 1, 3, dan 6 bulan, 1 dan 4 tahun, sejak 2015, atau semua, plus skala linear atau log. Pilihan ikut tersimpan di URL, contohnya `?rentang=all&skala=log&halving=0`.
- Zoom dengan menyeret mendatar di grafik mana pun (semua grafik ikut), dan tombol Atur ulang tampilan. Zoom ikut tersimpan di URL, contohnya `?dari=2020-01-01&sampai=2020-12-31`, jadi bisa dibagikan.
- Unduh PNG tiap grafik (dengan judul, legenda, dan sumber) dan unduh CSV seluruh riwayat, termasuk market cap, realized cap, dan Z-Score.
- Tabel 30 hari terakhir, tabel peristiwa (halving dan periode harga di bawah realized price, masing-masing bisa dibuka di grafik), tanya jawab, dan cara baca.
- Data Coin Metrics diambil ulang otomatis tiap 15 menit selama tab terlihat.
- Navigasi bagian di bawah judul; link ke bagian yang dilipat (misalnya `#peristiwa`) ikut membukanya, juga saat dibuka langsung dari URL.

Halaman ini untuk edukasi, bukan rekomendasi beli atau jual.

## Sumber data

| Sumber | Metrik | Cara pakai | Lisensi |
|---|---|---|---|
| [Coin Metrics Community API](https://docs.coinmetrics.io/api/v4) | `PriceUSD`, `CapMVRVCur`, `CapMrktCurUSD`, harian sejak 2010-07-18 | Diambil langsung dari browser. Kalau gagal, halaman memakai salinan di `data/btc_coinmetrics.json` | CC BY-NC 4.0: wajib atribusi, tidak untuk komersial |
| [BGeometrics](https://charts.bgeometrics.com/) | Realized price, versi gratis telat 7 hari dan hanya 4 tahun terakhir | Diambil langsung dari browser, hanya untuk cek silang. Tidak disimpan di repo | Mengikuti ketentuan BGeometrics |

Realized price dihitung sebagai `PriceUSD / CapMVRVCur`, karena metrik realized cap langsung (`CapRealUSD`) tidak dibuka untuk akses gratis. Rumus ini setara secara matematis: MVRV = market cap / realized cap = harga / realized price.

Realized cap dihitung sebagai `CapMrktCurUSD / CapMVRVCur`. MVRV Z-Score = (market cap - realized cap) / simpangan baku market cap dari awal data sampai hari itu, mulai setelah 365 hari data.

Kedua API mengizinkan permintaan langsung dari browser (CORS `*`), jadi situs ini tidak butuh server atau proses build.

Batas pemakaian: Coin Metrics Community mengizinkan 6.000 permintaan per 20 detik per IP. BGeometrics gratis hanya 10 permintaan per jam per IP, jadi jawabannya disimpan 12 jam di `localStorage` browser. Kalau batas itu terlampaui dan belum ada cache, bagian cek silang dikosongkan dan baris status menyebutkannya.

## Menjalankan di komputer sendiri

```bash
python -m http.server 8000
```

Lalu buka http://localhost:8000. Halaman perlu dibuka lewat server lokal, bukan dengan membuka `index.html` langsung dari folder, karena browser memblokir `fetch` dari `file://`.

Tambahkan `?sumber=salinan` di URL untuk menguji mode salinan tanpa memanggil API Coin Metrics.

## Memperbarui salinan data

```bash
python scripts/fetch_data.py
```

Skrip ini hanya memakai pustaka standar Python. Salinan cukup diperbarui sesekali, karena dipakai hanya kalau API langsung gagal.

## Uji

`sh uji/jalankan.sh` menjalankan enam halaman uji di Edge headless dengan salinan data: interaksi (rentang, skala, seret untuk zoom, atur ulang, tombol Lihat), unduh (3 PNG dan CSV), keyboard (zoom dengan + dan -), zoom di URL, navigasi bagian, dan lebar di layar 390px. Satu halaman gagal kalau tidak selesai atau mencatat error JS. Angka yang dicetak tetap perlu dibaca, karena uji ini memastikan alurnya jalan, bukan kebenaran setiap nilai. Halaman masih memanggil BGeometrics yang dibatasi 10 permintaan per jam per IP, jadi uji berulang bisa membuat bagian cek silang kosong sementara.

## Deploy

Situs ini statis tanpa build, jadi bisa di-host di mana saja.

**GitHub Pages**: Settings, Pages, Source "Deploy from a branch", branch `main`, folder `/ (root)`. Di akun GitHub gratis, Pages hanya tersedia untuk repo publik.

**Vercel**: buka vercel.com/new, import repo ini, Framework Preset `Other`, kosongkan Build Command, Output Directory `.` (akar repo). Setiap push ke `main` akan deploy ulang otomatis. Vercel juga bisa dipakai untuk repo privat.

## Struktur

```
index.html                  halaman
assets/app.js               ambil data, hitung, gambar grafik (d3)
assets/style.css            gaya, termasuk mode gelap
assets/vendor/d3.v7.min.js  d3 v7.9.2 (lisensi ISC, lihat d3-LICENSE.txt)
data/btc_coinmetrics.json   salinan data Coin Metrics untuk cadangan
scripts/fetch_data.py       pembaru salinan data
```
