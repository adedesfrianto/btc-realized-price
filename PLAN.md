# Rencana

Tujuan: halaman web publik yang membandingkan harga Bitcoin dengan realized price dan MVRV dari data gratis, bisa dibuka siapa saja tanpa login.

- [x] Uji sumber data gratis: Coin Metrics Community (PriceUSD, CapMVRVCur) dan BGeometrics (realized price, telat 7 hari). Keduanya mengizinkan CORS.
- [x] Turunkan realized price = harga / MVRV, cek silang ke BGeometrics (rata-rata selisih 0,02% dalam 4 tahun).
- [x] Situs statis: ambil data langsung dari browser, dengan salinan Coin Metrics di repo sebagai cadangan.
- [x] Filter rentang dan skala, tersimpan di URL.
- [x] Mode gelap, tampilan sempit, tooltip, dan navigasi keyboard di grafik.
- [x] Uji tampilan di browser headless: mode live, mode salinan, skala log, lebar 375 px, dan tiga jalur cache BGeometrics. Semua tanpa error.
- [x] Cache BGeometrics 12 jam di localStorage, karena versi gratisnya dibatasi 10 permintaan per jam per IP.
- [ ] Repo GitHub di akun pribadi.
- [ ] Deploy publik (GitHub Pages atau Vercel), lalu cek URL publiknya.
- [ ] Opsional: GitHub Action harian untuk memperbarui salinan data (butuh token gh dengan scope `workflow`).
