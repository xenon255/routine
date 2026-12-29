/* Rechenkern: reine Funktionen ohne DOM. Läuft im Browser (window.Engine) und in Node (Tests). */
(function (root) {
  const DAY = 864e5;
  const dn = iso => { const [y, m, d] = iso.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY); };
  const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
  const today = () => { const d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
  const EPS = 1e-9;

  const ORDER = { buy: 0, dividend: 1, sell: 2 };
  const sortTx = txs => txs.map((t, i) => [t, i])
    .sort((a, b) => a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : ORDER[a[0].type] - ORDER[b[0].type] || a[1] - b[1])
    .map(x => x[0]);

  // Zahlungsströme einer Buchung, nach Gebühren und Steuern
  const inflow = t => t.type === "buy" ? t.shares * t.price + (t.fee || 0) + (t.tax || 0) : 0;
  const outflow = t => t.type === "sell" ? t.shares * t.price - (t.fee || 0) - (t.tax || 0)
    : t.type === "dividend" ? t.amount - (t.fee || 0) - (t.tax || 0) : 0;

  // Führt Bestände. method: "fifo" (Standard, wie im deutschen Steuerrecht) oder "avg" (Durchschnitt)
  class Book {
    constructor(method = "fifo") { this.method = method; this.pos = new Map(); this.errors = []; }
    get(id) {
      if (!this.pos.has(id)) this.pos.set(id, { asset: id, lots: [], shares: 0, cost: 0, realized: 0, dividends: 0, tax: 0, fees: 0 });
      return this.pos.get(id);
    }
    apply(t) {
      const p = this.get(t.asset), fee = t.fee || 0;
      p.fees += fee; p.tax += t.tax || 0;
      if (t.type === "buy") {
        const cost = t.shares * t.price + fee;
        p.lots.push({ n: t.shares, unit: cost / t.shares });
        p.shares += t.shares; p.cost += cost;
      } else if (t.type === "sell") {
        if (t.shares > p.shares + 1e-6) this.errors.push(t);
        const n = Math.min(t.shares, p.shares);
        let basis = 0;
        if (this.method === "avg") basis = p.shares > EPS ? p.cost / p.shares * n : 0;
        else {
          let left = n;
          while (left > EPS && p.lots.length) {
            const l = p.lots[0], k = Math.min(l.n, left);
            basis += k * l.unit; l.n -= k; left -= k;
            if (l.n <= EPS) p.lots.shift();
          }
        }
        p.shares -= n; p.cost -= basis;
        p.realized += n * t.price - fee - basis;
        if (p.shares < 1e-8) { p.shares = 0; p.cost = 0; p.lots = []; }
      } else p.dividends += t.amount - fee;
      return p;
    }
  }

  const validate = txs => { const b = new Book(); sortTx(txs).forEach(t => b.apply(t)); return b.errors; };

  // Kursverlauf eines Wertes: gepflegte Kurse; Buchungskurse füllen nur Lücken
  function pricePoints(asset, txs) {
    const m = {};
    for (const t of txs) if (t.asset === asset.id && t.type !== "dividend") m[t.date] = t.price;
    Object.assign(m, asset.p || {});
    return Object.keys(m).sort().map(k => [dn(k), m[k]]);
  }

  // Tagesreihe des Depots: Marktwert, Einstand der offenen Positionen, Zu- und Abflüsse
  function series(txs, assets, until = today(), method = "fifo") {
    const all = sortTx(txs).filter(t => dn(t.date) <= until);
    const out = { start: 0, value: [], cost: [], inn: [], out: [] };
    if (!all.length) return out;
    out.start = dn(all[0].date);
    const book = new Book(method), cur = new Map();
    for (const id of new Set(all.map(t => t.asset))) cur.set(id, { pts: pricePoints(assets[id], all), i: -1 });
    let k = 0;
    for (let d = out.start; d <= until; d++) {
      let a = 0, b = 0;
      while (k < all.length && dn(all[k].date) === d) { a += inflow(all[k]); b += outflow(all[k]); book.apply(all[k++]); }
      let v = 0, c = 0;
      for (const [id, q] of cur) {
        while (q.i + 1 < q.pts.length && q.pts[q.i + 1][0] <= d) q.i++;
        const p = book.pos.get(id);
        if (p && p.shares) { v += p.shares * (q.i >= 0 ? q.pts[q.i][1] : 0); c += p.cost; }
      }
      out.value.push(v); out.cost.push(c); out.inn.push(a); out.out.push(b);
    }
    return out;
  }

  // Zeitgewichtete Rendite, kumuliert ab Index i0 (Startwert dieses Tages; -1 = vor der ersten Buchung)
  function twr(s, i0 = -1, i1 = s.value.length - 1) {
    const r = []; let f = 1;
    for (let i = i0 + 1; i <= i1; i++) {
      const base = (i > 0 ? s.value[i - 1] : 0) + s.inn[i];
      if (base > 1e-6) f *= (s.value[i] + s.out[i]) / base;
      r.push(f - 1);
    }
    return r;
  }

  // Interner Zinsfuß p. a.; flows: [[Tag, Betrag]], Einzahlungen negativ
  function xirr(flows) {
    if (!flows.some(f => f[1] < 0) || !flows.some(f => f[1] > 0)) return null;
    const t0 = flows[0][0];
    const npv = r => flows.reduce((s, [d, a]) => s + a / Math.pow(1 + r, (d - t0) / 365), 0);
    let lo = -0.9999, hi = 1;
    while (npv(hi) > 0 && hi < 1e6) hi *= 4;
    if (npv(lo) * npv(hi) > 0) return null;
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (npv(lo) * npv(m) <= 0) hi = m; else lo = m; }
    return (lo + hi) / 2;
  }

  function period(s, i0 = -1) {
    const n = s.value.length;
    if (!n) return { gain: 0, twr: 0, irr: null, days: 0 };
    const v0 = i0 >= 0 ? s.value[i0] : 0, v1 = s.value[n - 1];
    let a = 0, b = 0; const flows = v0 ? [[s.start + i0, -v0]] : [];
    for (let i = i0 + 1; i < n; i++) {
      a += s.inn[i]; b += s.out[i];
      if (s.inn[i]) flows.push([s.start + i, -s.inn[i]]);
      if (s.out[i]) flows.push([s.start + i, s.out[i]]);
    }
    flows.push([s.start + n - 1, v1]);
    const r = twr(s, i0), days = n - 1 - Math.max(i0, 0);
    return { gain: v1 - v0 - a + b, twr: r.length ? r[r.length - 1] : 0, irr: days >= 365 ? xirr(flows) : null, days };
  }

  // Monatsrenditen: { "2025": [12 Werte oder null], ... }
  function monthly(s) {
    const res = {}; let f = 1, key = null;
    const put = () => { const [y, m] = key.split("-"); (res[y] ||= Array(12).fill(null))[m - 1] = f - 1; };
    for (let i = 0; i < s.value.length; i++) {
      const k = iso(s.start + i).slice(0, 7);
      if (k !== key) { if (key) put(); key = k; f = 1; }
      const base = (i ? s.value[i - 1] : 0) + s.inn[i];
      if (base > 1e-6) f *= (s.value[i] + s.out[i]) / base;
    }
    if (key) put();
    return res;
  }

  // Größter Rückgang vom Hoch, auf Basis der zeitgewichteten Rendite
  function drawdown(s) {
    let hi = 1, worst = 0;
    for (const r of twr(s)) { hi = Math.max(hi, 1 + r); worst = Math.min(worst, (1 + r) / hi - 1); }
    return worst;
  }

  // Hochrechnung: Ausschüttungen der letzten 365 Tage je Stück × heutiger Bestand, ein Jahr später
  function forecast(txs, now = today()) {
    const book = new Book(), pays = [];
    for (const t of sortTx(txs)) {
      if (dn(t.date) > now) continue;
      if (t.type === "dividend" && dn(t.date) > now - 365) {
        const n = book.get(t.asset).shares;
        if (n) pays.push([t, t.amount / n]);
      }
      book.apply(t);
    }
    return pays.map(([t, per]) => ({ asset: t.asset, day: dn(t.date) + 365, amount: per * book.get(t.asset).shares })).filter(x => x.amount > 0);
  }

  // ---- CSV ----
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, "");
    const head = text.split(/\r?\n/, 20).reduce((a, b) => b.split(/[;\t,]/).length > a.split(/[;\t,]/).length ? b : a, "");
    const sep = [";", "\t", ","].map(c => [head.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1];
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell) q = true;
      else if (c === sep) { row.push(cell); cell = ""; }
      else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else if (c !== "\r") cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim()));
  }
  const COLS = {
    date: ["date", "datum", "datetime", "buchungsdatum"], type: ["type", "typ", "art", "buchungstyp"],
    shares: ["shares", "nominale", "stück", "stueck", "anteile", "anzahl", "quantity"], price: ["price", "kurs", "preis", "stückpreis"],
    amount: ["amount", "betrag", "bruttobetrag", "wert", "wert eur", "gesamt"], fee: ["fee", "fees", "gebühr", "gebühren", "provision", "transaktionskosten", "transaktionskosten und/oder", "transaktionsgebühren", "autofx gebühr"], tax: ["tax", "taxes", "steuer", "steuern"],
    isin: ["identifier", "isin", "symbol", "wkn"], name: ["holdingname", "name", "wertpapier", "wertpapiername", "bezeichnung", "holding", "produkt", "product", "description"],
    cls: ["assettype", "asset_class", "klasse", "anlageklasse"], currency: ["currency", "währung"], status: ["status"]
  };
  const TYPES = { buy: ["buy", "kauf", "transferin", "einlieferung", "sparplan", "savingsplan", "savingsplanexecution"], sell: ["sell", "verkauf", "transferout", "auslieferung"], dividend: ["dividend", "dividende", "ausschüttung", "distribution"] };
  const CLS = { security: "Aktie", stock: "Aktie", aktie: "Aktie", etf: "ETF", fund: "Fonds", fonds: "Fonds", crypto: "Krypto", krypto: "Krypto", bond: "Anleihe", anleihe: "Anleihe", commodity: "Rohstoff", rohstoff: "Rohstoff" };
  function parseDate(s) {
    s = s.trim(); let y, m, d, x;
    if ((x = s.match(/^(\d{4})-(\d\d)-(\d\d)/))) [, y, m, d] = x;
    else if ((x = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/))) [, d, m, y] = x;
    else return null;
    const r = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return iso(dn(r)) === r ? r : null;
  }
  // Liefert { rows: [{date,type,shares,price,amount,fee,tax,isin,name,cls}], skipped: [{line,why}] }
  function readTransactions(text, now = today()) {
    const file = parseCSV(text), skipped = [], rows = [];
    // Manche Banken stellen der Tabelle Kontodaten voran: Kopfzeile suchen
    const low = r => r.map(h => h.trim().toLowerCase()), h0 = file.slice(0, 20).findIndex(r => { const l = low(r); return COLS.date.some(c => l.includes(c)) && [...COLS.type, ...COLS.shares].some(c => l.includes(c)); });
    const all = file.slice(Math.max(0, h0));
    if (all.length < 2) return { rows, skipped, error: "Die Datei enthält keine Buchungszeilen." };
    const head = low(all[0]), col = {};
    for (const k in COLS) { const hit = COLS[k].find(a => head.includes(a)); if (hit) col[k] = head.indexOf(hit); }
    // Ohne Typ-Spalte (z. B. Degiro) zeigt das Vorzeichen der Stückzahl Kauf oder Verkauf
    if (!("date" in col) || !("type" in col || "shares" in col) || !("isin" in col || "name" in col)) return { rows, skipped, error: "Es fehlen Spalten. Nötig sind Datum, Typ und ISIN oder Name." };
    const nums = ["shares", "price", "amount", "fee", "tax"].filter(k => k in col);
    const comma = all.slice(1).some(r => nums.some(k => /,\d*$/.test((r[col[k]] || "").trim())));
    const num = s => { s = (s || "").replace(/[\s€']/g, ""); if (!s) return 0; return Number(comma ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")); };
    const typeOf = r => { if (!("type" in col)) return num(r[col.shares]) < 0 ? "sell" : num(r[col.shares]) > 0 ? "buy" : undefined; const raw = (r[col.type] || "").trim().toLowerCase().replace(/[\s_-]/g, ""); return Object.keys(TYPES).find(k => TYPES[k].includes(raw)); };
    // Dateien aus Kontosicht führen Käufe negativ; dort sind gezahlte Steuern ebenfalls negativ
    const cash = head.includes("account_type") || "type" in col && all.slice(1).some(r => typeOf(r) === "buy" && num(r[col.amount]) < 0);
    const unit = (r, k) => k in col && !head[col[k] + 1] ? (r[col[k] + 1] || "").trim().toUpperCase() : "";
    all.slice(1).forEach((r, i) => {
      const g = k => k in col ? (r[col[k]] || "").trim() : "", bad = why => skipped.push({ line: i + 2, why });
      const date = parseDate(g("date")) || parseDate(g("date").replace(/^(\d\d)-(\d\d)-(\d{4})/, "$1.$2.$3")), type = typeOf(r);
      if (!date) return bad("Datum nicht lesbar");
      if (dn(date) > now) return bad("Datum liegt in der Zukunft");
      if (/cancel|reject|expired|stornier|pending|offen/i.test(g("status"))) return bad("nicht ausgeführt");
      if (/^(security ?transfer|securities transfer|corporate ?action|transfer)/i.test(g("type")) && num(g("shares"))) return bad(`„${g("type")}“ mit Stückzahl: bitte mit Einstandskurs von Hand erfassen`);
      if (!type) return bad(`Typ „${g("type")}“ wird nicht unterstützt`);
      if (g("currency") && g("currency").toUpperCase() !== "EUR") return bad(`Währung ${g("currency")}: nur EUR wird importiert`);
      const isin = g("isin").toUpperCase(), name = g("name") || isin;
      if (!name) return bad("ISIN und Name fehlen");
      let shares = Math.abs(num(g("shares"))), price = num(g("price")), amount = Math.abs(num(g("amount")));
      const fee = Math.abs(num(g("fee"))); let tax = num(g("tax"));
      if (cash && tax < 0) tax = -tax;
      if (![shares, price, amount, fee, tax].every(Number.isFinite)) return bad("Zahl nicht lesbar");
      const pu = unit(r, "price"), au = unit(r, "amount");
      if (pu && pu !== "EUR") { if (au !== "EUR" || !amount) return bad(`Währung ${pu}: kein Eurobetrag vorhanden`); price = 0; }
      if (type === "dividend" && num(g("amount")) < 0 && cash) return void rows.push({ undo: true, line: i + 2, date, isin, amount });
      if (type === "dividend") { amount = amount || shares * price; if (!amount) return bad("Betrag fehlt"); shares = 0; price = 0; }
      else { if (!shares) return bad("Stückzahl fehlt"); price = price || amount / shares; if (!(price >= 0)) return bad("Kurs ungültig"); amount = 0; }
      rows.push({ date, type, shares, price, amount, fee, tax, isin, name, cls: CLS[g("cls").toLowerCase()] || "Aktie" });
    });
    // Stornierte Ausschüttung hebt die letzte gleich hohe derselben ISIN auf
    const out = [];
    for (const q of rows) {
      if (!q.undo) { out.push(q); continue; }
      const k = out.findLastIndex(p => p.type === "dividend" && p.isin === q.isin && Math.abs(p.amount - q.amount) < .005);
      if (k >= 0) out.splice(k, 1); else skipped.push({ line: q.line, why: "Storno ohne passende Dividende" });
    }
    return { rows: out, skipped };
  }

  root.Engine = { dn, iso, today, sortTx, inflow, outflow, Book, validate, pricePoints, series, twr, xirr, period, monthly, drawdown, forecast, parseCSV, readTransactions };
  if (typeof module !== "undefined") module.exports = root.Engine;
})(typeof window !== "undefined" ? window : globalThis);
