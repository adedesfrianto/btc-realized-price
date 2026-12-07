/* Bitcoin: harga vs realized price.
 * Realized price = harga / MVRV, dari Coin Metrics Community API (PriceUSD, CapMVRVCur).
 * Data diambil langsung dari browser; kalau gagal, pakai salinan di data/btc_coinmetrics.json.
 * BGeometrics hanya diambil langsung, untuk cek silang.
 */
(() => {
  'use strict';

  const CM_URL = 'https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc&metrics=PriceUSD,CapMVRVCur,CapMrktCurUSD&frequency=1d&page_size=10000';
  const BG_URL = 'https://bitcoin-data.com/v1/realized-price';
  const SNAPSHOT_URL = 'data/btc_coinmetrics.json';
  const RANGES = ['1m', '3m', '6m', '1y', '4y', '2015', 'all'];
  const SCALES = ['linear', 'log'];
  // Tanggal halving Bitcoin (blok 210.000, 420.000, 630.000, 840.000).
  const HALVINGS = ['2012-11-28', '2016-07-09', '2020-05-11', '2024-04-20'];
  const HALVING_BLOCKS = [210000, 420000, 630000, 840000];
  const S1 = 'var(--series-1)';
  const S2 = 'var(--series-2)';

  // Format angka dan tanggal gaya Indonesia.
  const loc = d3.formatLocale({decimal: ',', thousands: '.', grouping: [3], currency: ['$', ''], minus: '-'});
  const tloc = d3.timeFormatLocale({
    dateTime: '%A, %e %B %Y %X', date: '%d/%m/%Y', time: '%H.%M.%S', periods: ['AM', 'PM'],
    days: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
    shortDays: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
    months: ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
    shortMonths: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
  });
  const parse = d3.utcParse('%Y-%m-%d');
  const fDay = tloc.utcFormat('%-d %b %Y');
  const fYear = tloc.utcFormat('%Y');
  const fMonth = tloc.utcFormat('%b %Y');
  const fDayShort = tloc.utcFormat('%-d %b');
  const fLocalTime = tloc.format('%-d %b %Y %H.%M');
  const fmt = (spec) => loc.format(spec);
  const usd = (v) => {
    if (v == null || !isFinite(v)) return 'n/a';
    const a = Math.abs(v);
    return '$' + (a >= 100 ? fmt(',.0f')(v) : a >= 1 ? fmt(',.2f')(v) : fmt('.3~r')(v));
  };
  const usdTick = (v) => {
    if (v === 0) return '$0';
    if (v >= 1) return '$' + fmt(',.0f')(v);
    return '$' + fmt(',.' + Math.max(1, -Math.floor(Math.log10(v))) + '~f')(v);
  };
  const pct = (v, d = 1) => (v == null || !isFinite(v)) ? 'n/a' : (v > 0 ? '+' : '') + fmt(',.' + d + 'f')(v) + '%';
  const usdBig = (v) => (v == null || !isFinite(v)) ? 'n/a'
    : v >= 1e12 ? '$' + fmt(',.2f')(v / 1e12) + ' triliun' : '$' + fmt(',.1f')(v / 1e9) + ' miliar';
  const num2 = (v) => (v == null || !isFinite(v)) ? 'n/a' : fmt(',.2f')(v);

  const state = {range: '4y', scale: 'linear', rp: null, recon: null, cm: null, bg: null, cmError: null, bgError: null};
  const query = new URLSearchParams(location.search);
  if (RANGES.includes(query.get('rentang'))) state.range = query.get('rentang');
  if (SCALES.includes(query.get('skala'))) state.scale = query.get('skala');
  state.halving = query.get('halving') !== '0';
  state.zoom = null;
  let cursorDate = null;
  const isoDate = /^\d{4}-\d{2}-\d{2}$/;
  if (isoDate.test(query.get('dari') || '') && isoDate.test(query.get('sampai') || '') && query.get('dari') < query.get('sampai')) {
    state.zoom = {from: query.get('dari'), to: query.get('sampai')};
  }
  const forceSnapshot = query.get('sumber') === 'salinan';

  // ---------- Data ----------

  async function fetchJson(url, ms = 20000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(url, {signal: ctl.signal});
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadCoinMetrics(liveOnly = false) {
    if (liveOnly && forceSnapshot) return null;
    if (!forceSnapshot) {
      try {
        const rows = [];
        let url = CM_URL;
        for (let page = 0; url && page < 10; page++) {
          const body = await fetchJson(url);
          (body.data || []).forEach((r) => {
            if (r.PriceUSD != null && r.CapMVRVCur != null) {
              rows.push({date: String(r.time).slice(0, 10), price_usd: Number(r.PriceUSD), mvrv: Number(r.CapMVRVCur), mcap_usd: r.CapMrktCurUSD == null ? null : Number(r.CapMrktCurUSD)});
            }
          });
          url = body.next_page_url || null;
        }
        if (rows.length) return {rows, mode: 'live', at: new Date()};
      } catch (err) {
        if (liveOnly) throw err;
        console.warn('Coin Metrics langsung gagal, memakai salinan:', err);
      }
    }
    if (liveOnly) return null;
    const snap = await fetchJson(SNAPSHOT_URL);
    return {rows: snap.rows, mode: 'snapshot', at: new Date(snap.fetched_at)};
  }

  // BGeometrics gratis dibatasi 10 permintaan per jam per IP, jadi jawabannya disimpan 12 jam di browser.
  // Datanya memang telat 7 hari, jadi cache ini tidak membuat angkanya lebih basi secara berarti.
  const BG_CACHE_KEY = 'btc-realized-price:bgeometrics:v1';
  const BG_CACHE_MS = 12 * 3600 * 1000;
  function readBgCache(anyAge) {
    try {
      const c = JSON.parse(localStorage.getItem(BG_CACHE_KEY));
      if (c && Array.isArray(c.rows) && c.rows.length && (anyAge || Date.now() - c.at < BG_CACHE_MS)) return c;
    } catch (err) { /* cache rusak atau localStorage tidak tersedia */ }
    return null;
  }

  async function loadBGeometrics() {
    const fresh = readBgCache(false);
    if (fresh) return fresh.rows;
    try {
      const body = await fetchJson(BG_URL);
      if (!Array.isArray(body)) throw new Error('Format jawaban BGeometrics tidak dikenali');
      const rows = body
        .filter((r) => r && r.d && Number(r.realizedPrice) > 0)
        .map((r) => ({date: String(r.d), realized_price: Number(r.realizedPrice)}))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      try { localStorage.setItem(BG_CACHE_KEY, JSON.stringify({at: Date.now(), rows})); } catch (err) { /* abaikan */ }
      return rows;
    } catch (err) {
      const stale = readBgCache(true);
      if (stale) return stale.rows;
      throw err;
    }
  }

  // Realized price harian: harga / MVRV. Jarak harga = (MVRV - 1) x 100.
  // Realized cap = market cap / MVRV. MVRV Z-Score = (market cap - realized cap) / simpangan baku market cap
  // dari awal data sampai hari itu (bertahap, tanpa data masa depan), mulai setelah 365 hari data.
  function buildRp(rows) {
    const rp = rows
      .map((r) => ({date: String(r.date), price: Number(r.price_usd), mvrv: Number(r.mvrv), mcap: r.mcap_usd == null ? NaN : Number(r.mcap_usd)}))
      .filter((r) => r.price > 0 && r.mvrv > 0)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      .map((r) => ({
        date: r.date, t: parse(r.date), price: r.price, realized: r.price / r.mvrv, mvrv: r.mvrv, gap_pct: (r.mvrv - 1) * 100,
        mcap: r.mcap > 0 ? r.mcap : null, rcap: r.mcap > 0 ? r.mcap / r.mvrv : null, z: null
      }));
    let n = 0, mean = 0, m2 = 0;
    rp.forEach((r) => {
      if (r.mcap == null) return;
      n++;
      const d = r.mcap - mean;
      mean += d / n;
      m2 += d * (r.mcap - mean);
      const sd = n > 1 ? Math.sqrt(m2 / (n - 1)) : 0;
      if (n >= 365 && sd > 0) r.z = (r.mcap - r.rcap) / sd;
    });
    return rp;
  }

  function latest(rp) {
    const last = rp[rp.length - 1];
    const t = new Date(last.date + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() - 30);
    const ref = t.toISOString().slice(0, 10);
    let prev = null;
    for (let i = rp.length - 1; i >= 0; i--) if (rp[i].date <= ref) { prev = rp[i]; break; }
    return Object.assign({}, last, {realized_chg_30d_pct: prev ? (last.realized / prev.realized - 1) * 100 : null});
  }

  // Angka tambahan: perubahan harga, jarak dari ATH, rentang 1 tahun, persentil MVRV.
  // Persentil = persen hari dengan MVRV sama atau lebih rendah dari hari terakhir.
  // Baris terakhir pada atau sebelum tanggal tertentu (rp urut naik).
  function rowOnOrBefore(rp, date) {
    for (let i = rp.length - 1; i >= 0; i--) if (rp[i].date <= date) return rp[i];
    return null;
  }
  const shiftDate = (date, days) => {
    const t = new Date(date + 'T00:00:00Z');
    t.setUTCDate(t.getUTCDate() + days);
    return t.toISOString().slice(0, 10);
  };

  function stats(rp) {
    const last = rp[rp.length - 1];
    const back = (days) => rowOnOrBefore(rp, shiftDate(last.date, -days));
    const chg = (days) => { const p = back(days); return p ? (last.price / p.price - 1) * 100 : null; };
    const ath = rp.reduce((m, r) => (r.price > m.price ? r : m), rp[0]);
    const yr = rp.filter((r) => r.date >= fromDate('1y', last.date));
    const perc = (rows) => (rows.filter((r) => r.mvrv <= last.mvrv).length / rows.length) * 100;
    return {
      chg7: chg(7), chg30: chg(30), ath,
      athGap: (last.price / ath.price - 1) * 100,
      yLo: d3.min(yr, (r) => r.price), yHi: d3.max(yr, (r) => r.price),
      p4: perc(rp.filter((r) => r.date >= fromDate('4y', last.date))),
      pAll: perc(rp)
    };
  }

  // Statistik realized price ala panel ringkas: terbaru, perubahan, persentil, tertinggi, rentang 1 tahun.
  function rpStats(rp) {
    const last = rp[rp.length - 1];
    const ch = (days) => {
      const p = rowOnOrBefore(rp, shiftDate(last.date, -days));
      return p ? {prev: p.realized, pct: (last.realized / p.realized - 1) * 100} : null;
    };
    const ath = rp.reduce((m, r) => (r.realized > m.realized ? r : m), rp[0]);
    const yr = rp.filter((r) => r.date >= fromDate('1y', last.date));
    const q = (rows) => (rows.filter((r) => r.realized <= last.realized).length / rows.length) * 100;
    return {
      last, c1: ch(1), c7: ch(7), c30: ch(30), ath,
      athGap: (last.realized / ath.realized - 1) * 100,
      yLo: d3.min(yr, (r) => r.realized), yHi: d3.max(yr, (r) => r.realized),
      q4: q(rp.filter((r) => r.date >= fromDate('4y', last.date))), qAll: q(rp),
      since: rp[0], n: rp.length
    };
  }

  // Periode harga di bawah realized price (MVRV < 1). Jeda 60 hari atau kurang digabung jadi satu periode.
  function belowEpisodes(rp, gapDays = 60) {
    const eps = [];
    let cur = null;
    rp.forEach((r) => {
      if (!(r.mvrv < 1)) return;
      if (cur && (r.t - cur.end.t) / 864e5 <= gapDays) {
        cur.end = r;
        cur.days++;
        if (r.mvrv < cur.min.mvrv) cur.min = r;
      } else {
        cur = {start: r, end: r, days: 1, min: r};
        eps.push(cur);
      }
    });
    const lastDate = rp[rp.length - 1].date;
    eps.forEach((e) => { e.ongoing = e.end.date === lastDate; });
    return eps;
  }

  function buildRecon(rp, bg) {
    const cm = new Map(rp.map((r) => [r.date, r.realized]));
    return bg
      .filter((b) => cm.has(b.date))
      .map((b) => ({date: b.date, t: parse(b.date), coinmetrics: cm.get(b.date), bgeometrics: b.realized_price, diff_pct: (cm.get(b.date) / b.realized_price - 1) * 100}));
  }

  function fromDate(range, lastDate) {
    const months = {'1m': 1, '3m': 3, '6m': 6}[range];
    if (months) {
      const t = new Date(lastDate + 'T00:00:00Z');
      t.setUTCMonth(t.getUTCMonth() - months);
      return t.toISOString().slice(0, 10);
    }
    if (range === '1y' || range === '4y') {
      const t = new Date(lastDate + 'T00:00:00Z');
      t.setUTCFullYear(t.getUTCFullYear() - (range === '1y' ? 1 : 4));
      return t.toISOString().slice(0, 10);
    }
    if (range === '2015') return '2015-01-01';
    return '0000-00-00';
  }
  const inRange = (rows) => {
    if (!state.rp || !state.rp.length) return [];
    if (state.zoom) return rows.filter((r) => r.date >= state.zoom.from && r.date <= state.zoom.to);
    const from = fromDate(state.range, state.rp[state.rp.length - 1].date);
    return rows.filter((r) => r.date >= from);
  };

  // ---------- Tampilan ----------

  const setText = (key, text) => document.querySelectorAll('[data-v="' + key + '"]').forEach((el) => { el.textContent = text; });
  const legendLabel = (key, fallback) => {
    const li = document.querySelector('[data-series="' + key + '"]');
    return li ? li.textContent.trim() : fallback;
  };
  const msg = (el, text) => {
    const p = document.createElement('p');
    p.className = 'btc-msg';
    p.textContent = text;
    el.replaceChildren(p);
  };

  function chart(el, o) {
    el.replaceChildren();
    const rows = o.rows;
    const W = Math.max(260, el.clientWidth || 600);
    const H = o.height;
    const top = 10, bottom = 26;
    const svg = d3.select(el).append('svg')
      .attr('width', W).attr('height', H)
      .attr('role', 'img').attr('tabindex', 0).attr('aria-label', o.aria);
    const back = svg.append('g');

    const ok = (v) => isFinite(v) && (!o.log || v > 0);
    const vals = [];
    rows.forEach((r) => o.series.forEach((s) => { if (ok(r[s.key])) vals.push(r[s.key]); }));
    if (o.ref != null && ok(o.ref)) vals.push(o.ref);
    let [lo, hi] = d3.extent(vals);
    // Batas atas opsional untuk skala linear, supaya beberapa nilai ekstrem di awal data tidak meratakan sisa grafik.
    const capped = !o.log && o.yCap != null && hi > o.yCap;
    if (capped) hi = o.yCap;
    let y;
    if (o.log) {
      y = d3.scaleLog().domain([lo, hi]).range([H - bottom, top]).nice();
    } else {
      if (o.yZero) lo = Math.min(0, lo);
      else { const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad; }
      y = d3.scaleLinear().domain([lo, hi]).range([H - bottom, top]).nice();
    }
    let ticks;
    if (o.log) {
      const [d0, d1] = y.domain();
      const decades = Math.log10(d1 / d0);
      const isPow = (v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9;
      const lead = (v) => Math.round(v / Math.pow(10, Math.floor(Math.log10(v) + 1e-9)));
      ticks = y.ticks().filter((v) => (decades > 3 ? isPow(v) : [1, 2, 5].includes(lead(v))));
      if (decades > 6) ticks = ticks.filter((v) => Math.round(Math.log10(v)) % 2 === 0);
    } else {
      ticks = y.ticks(Math.max(3, Math.floor((H - top - bottom) / 50)));
    }

    // Margin kiri dari label sumbu y terlebar, margin kanan dari label nilai ujung.
    const yText = svg.append('g').selectAll('text').data(ticks).join('text').text(o.yFmt).attr('dy', '0.32em');
    let lw = 0;
    yText.each(function () { lw = Math.max(lw, this.getComputedTextLength()); });
    const left = Math.ceil(lw) + 10;

    const last = rows[rows.length - 1];
    const ends = o.series.map((s) => ({s, v: last[s.key], y: ok(last[s.key]) ? y(last[s.key]) : NaN})).filter((e) => isFinite(e.y));
    let showEnds = ends.length > 0;
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (Math.abs(ends[i].y - ends[j].y) < 16) showEnds = false;
    let right = 28;
    let endText = null;
    if (showEnds) {
      endText = svg.append('g').selectAll('text').data(ends).join('text').attr('class', 'btc-end').attr('dy', '0.32em').text((e) => o.endFmt(e.v));
      let ew = 0;
      endText.each(function () { ew = Math.max(ew, this.getComputedTextLength()); });
      right = Math.max(right, Math.ceil(ew) + 14);
    }

    const x = d3.scaleUtc().domain(d3.extent(rows, (r) => r.t)).range([left, W - right]);
    const iw = W - left - right;
    yText.attr('x', left - 8).attr('y', (v) => y(v)).attr('text-anchor', 'end');
    if (endText) endText.attr('x', W - right + 10).attr('y', (e) => e.y);

    back.selectAll('line.g').data(ticks).join('line').attr('class', 'g')
      .attr('x1', left).attr('x2', W - right).attr('y1', (v) => y(v)).attr('y2', (v) => y(v))
      .style('stroke', 'var(--grid)').attr('stroke-width', 1).attr('shape-rendering', 'crispEdges');

    if (o.bands) {
      const [a, b] = o.bands;
      const runs = [];
      let s0 = null;
      rows.forEach((r, i) => {
        const below = r[a] < r[b];
        if (below && s0 == null) s0 = i;
        if (s0 != null && (!below || i === rows.length - 1)) { runs.push([rows[s0].t, rows[below ? i : i - 1].t]); s0 = null; }
      });
      const dayPx = Math.max(1, iw / Math.max(1, rows.length));
      back.selectAll('rect.band').data(runs).join('rect').attr('class', 'band')
        .attr('x', (d) => x(d[0])).attr('y', top)
        .attr('width', (d) => Math.max(1, Math.min(W - right, x(d[1]) + dayPx) - x(d[0])))
        .attr('height', H - bottom - top)
        .style('fill', 'var(--band)');
    }
    if (o.ref != null && ok(o.ref)) {
      const ry = y(o.ref);
      if (ry >= top && ry <= H - bottom) {
        back.append('line').attr('x1', left).attr('x2', W - right).attr('y1', ry).attr('y2', ry)
          .style('stroke', 'var(--ref)').attr('stroke-width', 1).attr('shape-rendering', 'crispEdges');
      }
    }

    if (o.halvings) {
      const [d0, d1] = x.domain();
      o.halvings.filter((h) => h >= d0 && h <= d1).forEach((h) => {
        const hx = x(h);
        back.append('line').attr('x1', hx).attr('x2', hx).attr('y1', top).attr('y2', H - bottom)
          .style('stroke', 'var(--ref)').attr('stroke-width', 1).attr('stroke-dasharray', '3 3').attr('shape-rendering', 'crispEdges');
        const edge = hx > W - right - 70;
        back.append('text').attr('x', edge ? hx - 4 : hx + 4).attr('y', top + 10).attr('text-anchor', edge ? 'end' : 'start')
          .style('fill', 'var(--text-2)').style('font-size', '11px').text('Halving ' + fYear(h));
      });
    }

    const [t0, t1] = x.domain();
    const years = (t1 - t0) / (365.25 * 864e5);
    const maxTicks = Math.max(2, Math.floor(iw / 80));
    let xticks, xf;
    if (years > 2) {
      xticks = x.ticks(d3.utcYear.every(Math.max(1, Math.ceil(years / maxTicks))));
      xf = fYear;
    } else if (years * 12 < 3) {
      xticks = x.ticks(Math.max(3, Math.min(maxTicks, 6)));
      xf = fDayShort;
    } else {
      const step = [1, 2, 3, 6, 12].find((m) => (years * 12) / m <= maxTicks) || 12;
      xticks = x.ticks(d3.utcMonth.every(step));
      xf = fMonth;
    }
    back.append('line').attr('x1', left).attr('x2', W - right).attr('y1', H - bottom).attr('y2', H - bottom)
      .style('stroke', 'var(--axis)').attr('stroke-width', 1).attr('shape-rendering', 'crispEdges');
    svg.append('g').selectAll('text').data(xticks).join('text')
      .attr('x', (t) => x(t)).attr('y', H - bottom + 17).attr('text-anchor', 'middle').text(xf);

    const clipId = (el.id || 'c') + '-clip';
    svg.append('defs').append('clipPath').attr('id', clipId)
      .append('rect').attr('x', left).attr('y', top - 2).attr('width', Math.max(1, iw)).attr('height', H - bottom - top + 4);
    o.series.forEach((s) => {
      const line = d3.line().defined((r) => ok(r[s.key])).x((r) => x(r.t)).y((r) => y(r[s.key]));
      svg.append('path').datum(rows).attr('d', line).attr('clip-path', 'url(#' + clipId + ')')
        .style('fill', 'none').style('stroke', s.color).attr('stroke-width', 2)
        .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
    });
    if (capped) {
      svg.append('text').attr('x', W - right - 4).attr('y', top + 24).attr('text-anchor', 'end')
        .style('font-size', '11px').style('paint-order', 'stroke').style('stroke', 'var(--surface)').style('stroke-width', '4px')
        .text('Sumbu dipotong di ' + o.yFmt(o.yCap) + '; nilai awal data lebih tinggi');
    }
    ends.forEach((e) => {
      svg.append('circle').attr('cx', x(last.t)).attr('cy', e.y).attr('r', 4)
        .style('fill', e.s.color).style('stroke', 'var(--surface)').attr('stroke-width', 2);
    });

    // Crosshair dan tooltip, juga lewat keyboard.
    const hover = svg.append('g').style('display', 'none');
    const vline = hover.append('line').attr('y1', top).attr('y2', H - bottom).style('stroke', 'var(--axis)').attr('stroke-width', 1);
    const dots = o.series.map((s) => hover.append('circle').attr('r', 4).style('fill', s.color).style('stroke', 'var(--surface)').attr('stroke-width', 2));
    const tip = document.createElement('div');
    tip.className = 'btc-tip';
    tip.hidden = true;
    el.appendChild(tip);
    const bis = d3.bisector((r) => r.t).center;
    let cur = rows.length - 1;
    // Titik terpilih dipertahankan antar render (zoom, ganti rentang) selama tanggalnya masih di rentang.
    if (cursorDate) {
      const ct = parse(cursorDate);
      if (ct >= rows[0].t && ct <= rows[rows.length - 1].t) cur = bis(rows, ct);
    }
    const show = (i) => {
      cur = Math.max(0, Math.min(rows.length - 1, i));
      const r = rows[cur];
      cursorDate = r.date;
      const px = x(r.t);
      hover.style('display', null);
      vline.attr('x1', px).attr('x2', px);
      o.series.forEach((s, k) => {
        const v = r[s.key];
        dots[k].style('display', ok(v) ? null : 'none').attr('cx', px).attr('cy', ok(v) ? y(v) : 0);
      });
      const head = document.createElement('div');
      head.className = 'btc-tip-date';
      head.textContent = fDay(r.t);
      const items = o.tip(r).map((it) => {
        const row = document.createElement('div');
        row.className = 'btc-tip-row';
        const k = document.createElement('span');
        k.className = 'btc-tip-k';
        if (it.color) {
          const key = document.createElement('span');
          key.className = 'btc-key-line';
          key.style.background = it.color;
          k.appendChild(key);
        }
        k.appendChild(document.createTextNode(it.label));
        const v = document.createElement('strong');
        v.textContent = it.value;
        row.append(k, v);
        return row;
      });
      tip.replaceChildren(head, ...items);
      tip.hidden = false;
      const tw = tip.offsetWidth;
      let tx = px + 14;
      if (tx + tw > W) tx = Math.max(0, px - 14 - tw);
      tip.style.transform = 'translate(' + Math.round(tx) + 'px,' + top + 'px)';
    };
    const hide = () => { hover.style('display', 'none'); tip.hidden = true; };
    // Seret mendatar untuk memperbesar rentang tanggal (semua grafik ikut).
    const sel = svg.append('rect').attr('y', top).attr('height', H - bottom - top)
      .style('fill', 'var(--band)').style('stroke', 'var(--ref)').attr('stroke-width', 1).style('display', 'none');
    const clampX = (px) => Math.max(left, Math.min(W - right, px));
    let dragX = null;
    svg.append('rect').attr('x', left).attr('y', top).attr('width', Math.max(1, iw)).attr('height', H - bottom - top)
      .style('fill', 'transparent').style('pointer-events', 'all').style('cursor', o.onZoom ? 'crosshair' : null)
      .on('pointerdown', (ev) => {
        if (!o.onZoom || ev.button !== 0) return;
        dragX = clampX(d3.pointer(ev)[0]);
        ev.currentTarget.setPointerCapture(ev.pointerId);
        ev.preventDefault();
      })
      .on('pointermove', (ev) => {
        const px = d3.pointer(ev)[0];
        show(bis(rows, x.invert(px)));
        if (dragX != null) {
          const a = Math.min(dragX, clampX(px));
          const b = Math.max(dragX, clampX(px));
          sel.style('display', null).attr('x', a).attr('width', b - a);
        }
      })
      .on('pointerup', (ev) => {
        if (dragX == null) return;
        const px = clampX(d3.pointer(ev)[0]);
        const a = Math.min(dragX, px);
        const b = Math.max(dragX, px);
        dragX = null;
        sel.style('display', 'none');
        if (b - a >= 8) o.onZoom(x.invert(a), x.invert(b));
      })
      .on('pointercancel', () => { dragX = null; sel.style('display', 'none'); })
      .on('pointerleave', () => { if (dragX == null) hide(); });
    svg.on('focus', () => show(cur)).on('blur', hide).on('keydown', (ev) => {
      const step = ev.shiftKey ? 30 : 1;
      if (ev.key === 'ArrowLeft') { show(cur - step); ev.preventDefault(); }
      else if (ev.key === 'ArrowRight') { show(cur + step); ev.preventDefault(); }
      else if (ev.key === 'Home') { show(0); ev.preventDefault(); }
      else if (ev.key === 'End') { show(rows.length - 1); ev.preventDefault(); }
      else if (ev.key === 'Escape') hide();
      else if ((ev.key === '+' || ev.key === '=') && o.onZoom && rows.length > 14) {
        // Perbesar ke separuh rentang di sekitar titik yang sedang dipilih.
        const half = Math.max(7, Math.floor(rows.length / 4));
        const a = Math.max(0, cur - half);
        const b = Math.min(rows.length - 1, cur + half);
        ev.preventDefault();
        o.onZoom(rows[a].t, rows[b].t);
        const again = el.querySelector('svg');
        if (again) again.focus();
      } else if (ev.key === '-' && o.onReset) {
        ev.preventDefault();
        o.onReset();
        const again = el.querySelector('svg');
        if (again) again.focus();
      }
    });
  }

  const els = {
    status: document.getElementById('status'),
    price: document.getElementById('price-chart'),
    mvrv: document.getElementById('mvrv-chart'),
    recon: document.getElementById('recon-chart'),
    z: document.getElementById('z-chart'),
    table: document.getElementById('table-rows'),
    range: document.getElementById('btc-range'),
    scale: document.getElementById('btc-scale'),
    halving: document.getElementById('btc-halving'),
    reset: document.getElementById('btc-reset'),
    zoom: document.getElementById('btc-zoom'),
    halvingRows: document.getElementById('halving-rows'),
    belowRows: document.getElementById('below-rows')
  };

  function renderSummary() {
    const l = latest(state.rp);
    const below = l.price < l.realized;
    setText('date', fDay(l.t));
    setText('price', usd(l.price));
    setText('realized', usd(l.realized));
    setText('pos', below ? 'di bawah' : 'di atas');
    setText('pnl', below ? 'rugi' : 'untung');
    setText('mvrv', num2(l.mvrv));
    setText('gap', pct(l.gap_pct));
    setText('rchg', pct(l.realized_chg_30d_pct));
    const st = stats(state.rp);
    const pr = (v) => fmt(',.0f')(v) + '%';
    setText('p4', pr(st.p4));
    setText('pall', pr(st.pAll));
    setText('chg7', pct(st.chg7));
    setText('chg30', pct(st.chg30));
    setText('athgap', pct(st.athGap));
    setText('athinfo', usd(st.ath.price) + ' pada ' + fDay(st.ath.t));
    setText('yrange', usd(st.yLo) + ' sampai ' + usd(st.yHi));
    renderRpStats();
    renderEvents();
  }

  function renderRpStats() {
    const s = rpStats(state.rp);
    const pr = (v) => fmt(',.0f')(v) + '%';
    setText('s-last', usd(s.last.realized));
    setText('s-lastdate', fDay(s.last.t));
    [['c1', s.c1], ['c7', s.c7], ['c30', s.c30]].forEach(([k, c]) => {
      setText('s-' + k, c ? pct(c.pct, 2) : 'n/a');
      setText('s-' + k + 'p', c ? usd(c.prev) : 'n/a');
    });
    setText('s-q4', pr(s.q4));
    setText('s-qall', pr(s.qAll));
    setText('s-ath', usd(s.ath.realized));
    setText('s-athdate', fDay(s.ath.t));
    setText('s-athgap', pct(s.athGap, 2));
    setText('s-yrange', usd(s.yLo) + ' sampai ' + usd(s.yHi));
    setText('s-since', fDay(s.since.t));
    setText('s-n', fmt(',.0f')(s.n));
    setText('s-rcap', usdBig(s.last.rcap));
    setText('s-mcap', usdBig(s.last.mcap));
    setText('s-z', s.last.z == null ? 'n/a' : num2(s.last.z));
  }

  const cell = (text, tag = 'td') => {
    const c = document.createElement(tag);
    c.textContent = text;
    return c;
  };
  const zoomButton = (from, to, label) => {
    const td = document.createElement('td');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btc-btn btc-btn-sm';
    b.dataset.zoomFrom = from;
    b.dataset.zoomTo = to;
    b.textContent = 'Lihat';
    b.setAttribute('aria-label', 'Lihat di grafik: ' + label);
    td.appendChild(b);
    return td;
  };

  function renderEvents() {
    const rp = state.rp;
    const lastDate = rp[rp.length - 1].date;
    const cap = (d) => (d > lastDate ? lastDate : d);
    els.halvingRows.replaceChildren(...HALVINGS.map((d, i) => {
      const r = rowOnOrBefore(rp, d);
      const tr = document.createElement('tr');
      tr.append(cell(fDay(parse(d))), cell(fmt(',.0f')(HALVING_BLOCKS[i])),
        cell(r ? usd(r.price) : 'n/a'), cell(r ? usd(r.realized) : 'n/a'), cell(r ? num2(r.mvrv) : 'n/a'),
        zoomButton(shiftDate(d, -180), cap(shiftDate(d, 180)), 'halving ' + fDay(parse(d))));
      return tr;
    }).reverse());
    const eps = belowEpisodes(rp);
    els.belowRows.replaceChildren(...eps.map((e) => {
      const tr = document.createElement('tr');
      tr.append(cell(fDay(e.start.t)), cell(e.ongoing ? 'masih berlangsung' : fDay(e.end.t)),
        cell(fmt(',.0f')(e.days)), cell(num2(e.min.mvrv)), cell(fDay(e.min.t)),
        zoomButton(shiftDate(e.start.date, -90), cap(shiftDate(e.end.date, 90)), 'periode mulai ' + fDay(e.start.t)));
      return tr;
    }).reverse());
  }

  function renderStatus() {
    const parts = [];
    if (state.cm) {
      parts.push(state.cm.mode === 'live'
        ? 'Sumber: Coin Metrics, diambil langsung ' + fLocalTime(state.cm.at) + ', diperbarui otomatis tiap 15 menit selama tab terbuka.'
        : 'Sumber: salinan data Coin Metrics per ' + fLocalTime(state.cm.at) + (forceSnapshot ? ', dipilih lewat URL.' : ', karena API langsung tidak bisa dihubungi.'));
    } else if (state.cmError) {
      parts.push('Data Coin Metrics gagal dimuat. Coba muat ulang halaman.');
    }
    if (state.bgError) parts.push('Data BGeometrics tidak bisa diambil (versi gratisnya dibatasi 10 permintaan per jam), jadi bagian cek silang kosong. Coba lagi nanti.');
    els.status.textContent = parts.join(' ');
  }

  function renderCharts() {
    if (!state.rp) return;
    const rows = inRange(state.rp);
    const log = state.scale === 'log';
    const halv = state.halving ? HALVINGS.map(parse) : null;
    // Sumbu y dari 0 hanya untuk rentang panjang; rentang pendek dan zoom mengikuti data supaya garisnya terbaca.
    const longView = !state.zoom && ['4y', '2015', 'all'].includes(state.range);
    const hl = document.getElementById('legend-halving');
    if (hl) hl.hidden = !state.halving;
    const span = rows.length ? ' dari ' + fDay(rows[0].t) + ' sampai ' + fDay(rows[rows.length - 1].t) : '';
    if (rows.length < 2) {
      msg(els.price, 'Tidak ada data di rentang ini.');
      msg(els.mvrv, 'Tidak ada data di rentang ini.');
    } else {
      const lp = legendLabel('price', 'Harga BTC');
      const lr = legendLabel('realized', 'Realized price');
      chart(els.price, {
        rows, height: 320, log, yZero: !log && longView, bands: ['price', 'realized'], halvings: halv, onZoom, onReset,
        series: [{key: 'price', color: S1}, {key: 'realized', color: S2}],
        yFmt: usdTick, endFmt: usd,
        aria: 'Grafik garis ' + lp + ' dan ' + lr + span,
        tip: (r) => [
          {label: lp, value: usd(r.price), color: S1},
          {label: lr, value: usd(r.realized), color: S2},
          {label: 'MVRV', value: num2(r.mvrv)}
        ]
      });
      const lm = legendLabel('mvrv', 'MVRV');
      chart(els.mvrv, {
        rows, height: 200, log, yZero: false, ref: 1, halvings: halv, onZoom, onReset, yCap: 10,
        series: [{key: 'mvrv', color: S1}],
        yFmt: (v) => fmt(',.2~f')(v), endFmt: num2,
        aria: 'Grafik garis ' + lm + span + ', dengan garis acuan di 1',
        tip: (r) => [
          {label: lm, value: num2(r.mvrv), color: S1},
          {label: 'Jarak harga', value: pct(r.gap_pct)}
        ]
      });
    }
    const zrows = rows.filter((r) => r.z != null);
    if (zrows.length < 2) {
      msg(els.z, state.rp.some((r) => r.z != null) ? 'Tidak ada data Z-Score di rentang ini.' : 'Data market cap tidak tersedia, jadi Z-Score tidak bisa dihitung.');
    } else {
      const lz = legendLabel('z', 'MVRV Z-Score');
      chart(els.z, {
        rows: zrows, height: 200, log: false, yZero: false, ref: 0, halvings: halv, onZoom, onReset,
        series: [{key: 'z', color: S1}],
        yFmt: (v) => fmt(',.1~f')(v), endFmt: num2,
        aria: 'Grafik garis ' + lz + ' dari ' + fDay(zrows[0].t) + ' sampai ' + fDay(zrows[zrows.length - 1].t) + ', dengan garis acuan di 0',
        tip: (r) => [
          {label: lz, value: num2(r.z), color: S1},
          {label: 'Market cap', value: usdBig(r.mcap)},
          {label: 'Realized cap', value: usdBig(r.rcap)}
        ]
      });
    }
    renderRecon();
  }

  function renderRecon() {
    const btn = document.querySelector('[data-png="recon-chart"]');
    if (btn) btn.disabled = true;
    if (state.bgError) {
      msg(els.recon, 'Data BGeometrics tidak bisa diambil saat ini.');
      ['rmean', 'rmax', 'rn', 'bgspan'].forEach((k) => setText(k, 'n/a'));
      return;
    }
    if (!state.recon || !state.bg) return;
    if (state.bg.length) setText('bgspan', 'dari ' + fDay(parse(state.bg[0].date)) + ' sampai ' + fDay(parse(state.bg[state.bg.length - 1].date)));
    const rows = inRange(state.recon);
    const abs = rows.map((r) => Math.abs(r.diff_pct));
    setText('rn', fmt(',.0f')(abs.length));
    setText('rmean', abs.length ? pct(d3.mean(abs), 2).replace('+', '') : 'n/a');
    setText('rmax', abs.length ? pct(d3.max(abs), 2).replace('+', '') : 'n/a');
    if (rows.length < 2) { msg(els.recon, 'Rentang ini tidak beririsan dengan data gratis BGeometrics.'); return; }
    const ld = legendLabel('diff_pct', 'Selisih');
    if (btn) btn.disabled = false;
    chart(els.recon, {
      rows, height: 180, log: false, yZero: false, ref: 0, onZoom, onReset,
      series: [{key: 'diff_pct', color: S1}],
      yFmt: (v) => fmt(',.2~f')(v) + '%', endFmt: (v) => pct(v, 2),
      aria: 'Grafik garis ' + ld + ' dari ' + fDay(rows[0].t) + ' sampai ' + fDay(rows[rows.length - 1].t),
      tip: (r) => [
        {label: 'Coin Metrics', value: usd(r.coinmetrics)},
        {label: 'BGeometrics', value: usd(r.bgeometrics)},
        {label: 'Selisih', value: pct(r.diff_pct, 2), color: S1}
      ]
    });
  }

  function renderTable() {
    const rows = state.rp.slice(-30).reverse();
    els.table.replaceChildren(...rows.map((r) => {
      const tr = document.createElement('tr');
      [fDay(r.t), usd(r.price), usd(r.realized), num2(r.mvrv), pct(r.gap_pct)].forEach((v) => {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      });
      return tr;
    }));
  }

  // ---------- Kontrol ----------

  // Tombol rentang dan skala bergaya segmen; zoom dari seret di grafik menimpa rentang sampai diatur ulang.
  const syncControls = () => {
    els.range.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(!state.zoom && b.dataset.val === state.range)));
    els.scale.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.val === state.scale)));
    els.halving.checked = state.halving;
    els.reset.disabled = !state.zoom;
    els.zoom.textContent = state.zoom
      ? 'Diperbesar: ' + fDay(parse(state.zoom.from)) + ' sampai ' + fDay(parse(state.zoom.to)) + '.'
      : '';
  };
  const onFilter = () => {
    const q = new URLSearchParams(location.search);
    q.set('rentang', state.range);
    q.set('skala', state.scale);
    q.set('halving', state.halving ? '1' : '0');
    if (state.zoom) { q.set('dari', state.zoom.from); q.set('sampai', state.zoom.to); }
    else { q.delete('dari'); q.delete('sampai'); }
    history.replaceState(null, '', '?' + q.toString() + location.hash);
    syncControls();
    renderCharts();
  };
  function onReset() {
    if (!state.zoom) return;
    state.zoom = null;
    onFilter();
  }
  function onZoom(a, b) {
    const from = a.toISOString().slice(0, 10);
    const to = b.toISOString().slice(0, 10);
    if (!state.rp || state.rp.filter((r) => r.date >= from && r.date <= to).length < 7) return;
    state.zoom = {from, to};
    onFilter();
  }
  els.range.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-val]');
    if (!b) return;
    state.range = b.dataset.val;
    state.zoom = null;
    onFilter();
  });
  els.scale.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-val]');
    if (!b) return;
    state.scale = b.dataset.val;
    onFilter();
  });
  els.halving.addEventListener('change', () => { state.halving = els.halving.checked; onFilter(); });
  els.reset.addEventListener('click', () => { state.zoom = null; onFilter(); });
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-zoom-from]');
    if (!b) return;
    state.zoom = {from: b.dataset.zoomFrom, to: b.dataset.zoomTo};
    onFilter();
    document.getElementById('grafik-harga').scrollIntoView({behavior: 'smooth', block: 'start'});
  });
  syncControls();

  let lastWidth = 0;
  let frame = 0;
  new ResizeObserver(() => {
    const w = els.price.clientWidth;
    if (Math.abs(w - lastWidth) < 2) return;
    lastWidth = w;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(renderCharts);
  }).observe(els.price);

  // Link ke bagian yang dilipat (details) ikut membukanya.
  const openTarget = (hash) => {
    const el = hash && hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (el && el.tagName === 'DETAILS') el.open = true;
  };
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href^="#"]');
    if (a) openTarget(a.getAttribute('href'));
  });
  window.addEventListener('hashchange', () => openTarget(location.hash));
  openTarget(location.hash);

  // ---------- Unduh ----------

  function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // PNG: salin gaya yang sudah dihitung ke klon SVG (variabel CSS tidak ikut terbawa), lalu gambar ke canvas.
  function downloadPng(btn) {
    const el = document.getElementById(btn.dataset.png);
    const svg = el && el.querySelector('svg');
    if (!svg || !state.rp) return;
    const clone = svg.cloneNode(true);
    const src = [svg, ...svg.querySelectorAll('*')];
    const dst = [clone, ...clone.querySelectorAll('*')];
    const props = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linejoin', 'stroke-linecap', 'opacity', 'display',
      'font-family', 'font-size', 'font-weight', 'text-anchor', 'shape-rendering'];
    src.forEach((n, i) => {
      const cs = getComputedStyle(n);
      props.forEach((p) => dst[i].style.setProperty(p, cs.getPropertyValue(p)));
    });
    clone.removeAttribute('tabindex');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const W = +svg.getAttribute('width');
    const H = +svg.getAttribute('height');
    const card = el.closest('.btc-card');
    const legend = [...card.querySelectorAll('.btc-legend li[data-series]')].map((li) => ({
      label: li.textContent.trim(),
      color: getComputedStyle(li.querySelector('.btc-key-line')).backgroundColor
    }));
    const head = legend.length ? 64 : 44, foot = 28, scale = 2;
    const bg = getComputedStyle(card).backgroundColor;
    const body = getComputedStyle(document.body);
    const title = card.querySelector('h2').textContent;
    const last = state.rp[state.rp.length - 1];
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = W * scale;
      c.height = (H + head + foot) * scale;
      const g = c.getContext('2d');
      g.scale(scale, scale);
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H + head + foot);
      g.fillStyle = body.color;
      g.font = '600 16px ' + body.fontFamily;
      g.fillText(title, 12, 28);
      g.font = '12px ' + body.fontFamily;
      let lx = 12;
      legend.forEach((it) => {
        g.fillStyle = it.color;
        g.fillRect(lx, 47, 16, 2);
        g.fillStyle = body.color;
        g.fillText(it.label, lx + 22, 52);
        lx += 22 + g.measureText(it.label).width + 16;
      });
      g.drawImage(img, 0, head);
      g.font = '12px ' + body.fontFamily;
      g.globalAlpha = 0.7;
      g.fillText('Sumber: ' + (btn.dataset.source || 'Coin Metrics Community (CC BY-NC 4.0)') + ', data per ' + fDay(last.t) + '. Edukasi, bukan rekomendasi.', 12, H + head + 18);
      c.toBlob((b) => b && saveBlob(b, 'btc-' + btn.dataset.name + '-' + last.date + '.png'), 'image/png');
    };
    img.src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], {type: 'image/svg+xml;charset=utf-8'}));
  }

  function downloadCsv() {
    if (!state.rp) return;
    const lines = ['tanggal,harga_usd,realized_price_usd,mvrv,jarak_harga_pct,market_cap_usd,realized_cap_usd,mvrv_z_score'];
    const opt = (v, d) => (v == null ? '' : v.toFixed(d));
    state.rp.forEach((r) => lines.push([r.date, r.price.toFixed(2), r.realized.toFixed(2), r.mvrv.toFixed(4), r.gap_pct.toFixed(2),
      opt(r.mcap, 0), opt(r.rcap, 0), opt(r.z, 4)].join(',')));
    saveBlob(new Blob([lines.join('\n') + '\n'], {type: 'text/csv;charset=utf-8'}), 'btc-realized-price-coinmetrics-' + state.rp[state.rp.length - 1].date + '.csv');
  }

  document.addEventListener('click', (ev) => {
    const png = ev.target.closest('[data-png]');
    if (png) downloadPng(png);
    else if (ev.target.closest('[data-csv]')) downloadCsv();
  });

  // ---------- Muat ----------

  const cmTask = loadCoinMetrics().then((cm) => {
    state.cm = cm;
    state.rp = buildRp(cm.rows);
    if (!state.rp.length) throw new Error('Data Coin Metrics kosong');
    renderSummary();
    renderTable();
    renderCharts();
    renderStatus();
  }).catch((err) => {
    console.error(err);
    state.cmError = err;
    [els.price, els.mvrv, els.recon].forEach((el) => msg(el, 'Data gagal dimuat. Coba muat ulang halaman.'));
    renderStatus();
  });

  const bgTask = loadBGeometrics().catch((err) => {
    console.warn('BGeometrics gagal:', err);
    state.bgError = err;
    return null;
  });

  Promise.all([cmTask, bgTask]).then(([, bg]) => {
    if (bg && state.rp) {
      state.bg = bg;
      state.recon = buildRecon(state.rp, bg);
    }
    if (state.rp) renderRecon();
    renderStatus();
    document.documentElement.setAttribute('data-ready', state.rp ? 'ok' : 'error');
  });

  // ---------- Auto refresh ----------
  // Hanya Coin Metrics yang diambil ulang. BGeometrics dibatasi 10 permintaan per jam dan
  // sudah di-cache, jadi cukup dihitung ulang terhadap realized price yang baru.
  // Kalau pengambilan ulang gagal, data yang sedang tampil dibiarkan, tidak diganti salinan.

  const REFRESH_MS = 15 * 60 * 1000;
  let refreshing = false;

  async function refresh() {
    if (refreshing || !state.rp || forceSnapshot) return;
    refreshing = true;
    try {
      const cm = await loadCoinMetrics(true);
      if (!cm) return;
      const rp = buildRp(cm.rows);
      if (!rp.length) return;
      state.cm = cm;
      state.rp = rp;
      if (state.bg) state.recon = buildRecon(rp, state.bg);
      renderSummary();
      renderTable();
      renderCharts();
      renderStatus();
    } catch (err) {
      console.warn('Auto refresh gagal, data lama dipertahankan:', err);
    } finally {
      refreshing = false;
    }
  }

  setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.cm && Date.now() - state.cm.at > REFRESH_MS) refresh();
  });
})();
