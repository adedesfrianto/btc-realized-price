# Bitcoin: harga vs realized price

Halaman web statis yang membandingkan harga Bitcoin dengan **realized price** (rata-rata harga beli pemegang, dihitung dari harga saat tiap koin terakhir berpindah on-chain) dan **MVRV**. Semua datanya dari API gratis, dengan cek silang ke sumber kedua.

Isi halaman:

- Angka terbaru: harga, realized price beserta perubahannya dalam 30 hari, MVRV, dan jarak harga ke realized price.
- Grafik harga vs realized price, dengan arsiran pada periode harga di bawah realized price.
- Grafik MVRV dengan garis acuan di 1.
- Cek silang ke BGeometrics: rata-rata dan maksimum selisih dalam rentang yang dipilih.
- Filter rentang (1 tahun, 4 tahun, sejak 2015, semua) dan skala (linear atau log). Pilihan filter ikut tersimpan di URL, contohnya `?rentang=all&skala=log`.
- Tabel 30 hari terakhir.

Halaman ini untuk edukasi, bukan rekomendasi beli atau jual.

## Sumber data

| Sumber | Metrik | Cara pakai | Lisensi |
|---|---|---|---|
| [Coin Metrics Community API](https://docs.coinmetrics.io/api/v4) | `PriceUSD`, `CapMVRVCur`, harian sejak 2010-07-18 | Diambil langsung dari browser. Kalau gagal, halaman memakai salinan di `data/btc_coinmetrics.json` | CC BY-NC 4.0: wajib atribusi, tidak untuk komersial |
| [BGeometrics](https://charts.bgeometrics.com/) | Realized price, versi gratis telat 7 hari dan hanya 4 tahun terakhir | Diambil langsung dari browser, hanya untuk cek silang. Tidak disimpan di repo | Mengikuti ketentuan BGeometrics |

Realized price dihitung sebagai `PriceUSD / CapMVRVCur`, karena metrik realized cap langsung (`CapRealUSD`) tidak dibuka untuk akses gratis. Rumus ini setara secara matematis: MVRV = market cap / realized cap = harga / realized price.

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
