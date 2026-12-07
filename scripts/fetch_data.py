"""Perbarui salinan data CoinMetrics yang dipakai situs saat API langsung tidak bisa dihubungi.

Jalankan dari akar repo:  python scripts/fetch_data.py
Menulis data/btc_coinmetrics.json berisi harga BTC (PriceUSD), MVRV (CapMVRVCur), dan market cap
(CapMrktCurUSD) harian. Realized cap = market cap / MVRV, karena CapRealUSD tidak dibuka untuk akses gratis.
Data Coin Metrics Community berlisensi CC BY-NC 4.0: wajib atribusi, tidak untuk komersial.
Data BGeometrics sengaja tidak disimpan; situs mengambilnya langsung dari API mereka.
"""
import json
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "btc_coinmetrics.json"
API = "https://community-api.coinmetrics.io/v4/timeseries/asset-metrics"
PARAMS = {
    "assets": "btc",
    "metrics": "PriceUSD,CapMVRVCur,CapMrktCurUSD",
    "frequency": "1d",
    "page_size": "10000",
}
HEADERS = {"User-Agent": "btc-realized-price/1.0"}


def get_json(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.load(resp)


def fetch_rows():
    url = API + "?" + urllib.parse.urlencode(PARAMS)
    rows = []
    while url:
        page = get_json(url)
        for r in page.get("data", []):
            if r.get("PriceUSD") is None or r.get("CapMVRVCur") is None:
                continue
            row = {
                "date": r["time"][:10],
                "price_usd": float(r["PriceUSD"]),
                "mvrv": float(r["CapMVRVCur"]),
            }
            if r.get("CapMrktCurUSD") is not None:
                row["mcap_usd"] = round(float(r["CapMrktCurUSD"]), 0)
            rows.append(row)
        url = page.get("next_page_url")
    rows.sort(key=lambda r: r["date"])
    dates = [r["date"] for r in rows]
    if len(dates) != len(set(dates)):
        raise SystemExit("Ada tanggal ganda di data CoinMetrics; salinan tidak ditulis.")
    return rows


def main():
    rows = fetch_rows()
    if not rows:
        raise SystemExit("CoinMetrics tidak mengembalikan baris; salinan tidak ditulis.")
    snapshot = {
        "fetched_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": API + "?" + urllib.parse.urlencode(PARAMS),
        "license": "Coin Metrics Community data, CC BY-NC 4.0",
        "rows": rows,
    }
    OUT.write_text(json.dumps(snapshot, separators=(",", ":")), encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {len(rows)} baris, {rows[0]['date']} s/d {rows[-1]['date']}")


if __name__ == "__main__":
    main()
