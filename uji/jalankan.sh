#!/bin/sh
# Uji asap halaman di Edge headless, dengan salinan data (?sumber=salinan) supaya tidak bergantung pada API.
# Jalankan dari akar repo:  sh uji/jalankan.sh
# Butuh Python (untuk server lokal) dan Microsoft Edge. Ganti jalur Edge lewat variabel EDGE kalau perlu.
# Satu halaman gagal kalau tidak selesai (DONE), mencetak TEST ERROR, atau mencatat error lebih dari 0.
# Angka yang dicetak tetap perlu dibaca: uji ini memastikan alur jalan, bukan kebenaran setiap nilai.
# Catatan: halaman masih memanggil BGeometrics (10 permintaan per jam per IP), jadi cek silang bisa kosong.
EDGE="${EDGE:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
PORT="${PORT:-8766}"
cd "$(dirname "$0")/.." || exit 1
python -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 2
gagal=0
for t in interaksi unduh keyboard zoom-url navigasi lebar-mobile; do
  out=$("$EDGE" --headless=new --disable-gpu --virtual-time-budget=25000 --dump-dom "http://127.0.0.1:$PORT/uji/$t.html" 2>/dev/null \
    | sed -n '/<pre id="o">/,/<\/pre>/p' | sed 's/<[^>]*>//g' | grep -v '^ *$' | grep -v 'log(\|textContent\|jobs\.\|let extra\|return n')
  if echo "$out" | grep -q 'DONE' && ! echo "$out" | grep -q 'TEST ERROR' && ! echo "$out" | grep -Eq 'errors[ =]*[1-9]'; then
    echo "LULUS  $t"
  else
    echo "GAGAL  $t"
    gagal=$((gagal + 1))
  fi
  echo "$out" | sed 's/^/    /' | cut -c1-160
done
echo "Gagal: $gagal"
exit "$gagal"
