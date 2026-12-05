# Log

- 2026-12-05: uji API Coin Metrics Community dan BGeometrics; realized price turunan harga / MVRV cocok dengan BGeometrics (rata-rata selisih 0,02%, maksimum 0,85%, 1.455 hari).
- 2026-12-05: prototipe dashboard di Claude, lalu dipindah jadi situs statis di repo ini dengan data live dan salinan cadangan.
- 2026-12-05: lisensi dicek: data Coin Metrics Community CC BY-NC 4.0 (atribusi, nonkomersial), d3 ISC. Data BGeometrics tidak disimpan di repo.
- 2026-12-05: uji headless menemukan BGeometrics menjawab 429 tanpa header CORS setelah 10 permintaan per jam; ditambah cache 12 jam plus cadangan cache lama, diuji untuk cache baru, cache lama, dan tanpa cache.
- 2026-12-05: hook penjaga diperbaiki supaya memeriksa berkas staged repo ini (sebelumnya 0 berkas), diuji dengan kredensial palsu yang ditolak.
- 2026-12-05: repo publik dibuat dan GitHub Pages aktif; build pertama selesai sekitar 30 detik, situs dicek di URL publik.
- 2026-12-06: auto refresh Coin Metrics tiap 15 menit saat tab terlihat; data lama dipertahankan kalau gagal, BGeometrics tidak di-poll.
- 2026-12-06: fitur dari referensi Coinglass: penanda halving (bisa dimatikan, `?halving=0`), tile persentil MVRV, perubahan 7 dan 30 hari, jarak dari ATH, rentang 1 tahun, unduh PNG tiap grafik, unduh CSV semua riwayat, tanya jawab. Diuji headless pada salinan data: 3 PNG valid (signature PNG) dan CSV 5.986 baris. Belum diperiksa secara visual isi PNG-nya.
