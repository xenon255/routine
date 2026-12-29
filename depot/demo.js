/* Beispieldepot: frei erfundene Wertpapiere mit simulierten Kursen. */
window.demoState = function () {
  const E = Engine, now = E.today(), begin = now - 1000;
  let seed = 20; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const defs = [
    ["welt", "Beispiel Weltaktien ETF", "ETF", "Gemischt", "Welt", 78, .13, .13],
    ["schwelle", "Beispiel Schwellenländer ETF", "ETF", "Gemischt", "Schwellenländer", 31, .06, .16],
    ["nord", "Nordwind Muster AG", "Aktie", "Energie", "Deutschland", 42, .09, .28],
    ["chip", "Siliton Muster Inc.", "Aktie", "Technologie", "USA", 120, .30, .34],
    ["pharma", "Medivalis Muster SA", "Aktie", "Gesundheit", "Schweiz", 88, .02, .2],
    ["haus", "Rheinhaus Muster SE", "Aktie", "Immobilien", "Deutschland", 27, -.10, .26],
    ["coin", "Mustercoin", "Krypto", "Krypto", "Welt", 2100, .25, .55]
  ];
  const market = Array.from({ length: 1001 }, gauss), assets = {}, tx = [];
  for (const [id, name, cls, sector, region, p0, mu, vol] of defs) {
    let v = p0; const p = {};
    for (let i = 0; i <= 1000; i++) {
      const d = begin + i, wd = new Date(d * 864e5).getUTCDay();
      if (cls !== "Krypto" && (wd === 0 || wd === 6)) continue;
      v *= Math.exp((mu - vol * vol / 2) / 255 + vol / 16 * (.65 * market[i] + .76 * gauss()));
      p[E.iso(d)] = +v.toFixed(2);
    }
    assets[id] = { id, name, isin: "", cls, sector, region, src: "manual", symbol: "", p };
  }
  const at = (id, off) => { let d = begin + off; while (!assets[id].p[E.iso(d)]) d++; return [E.iso(d), assets[id].p[E.iso(d)]]; };
  let n = 0;
  const add = (type, id, off, shares, x = {}) => { const [date, price] = at(id, off); tx.push({ id: "d" + n++, pf: "p1", asset: id, type, date, shares, price, amount: 0, fee: 1, tax: 0, ...x }); };
  add("buy", "welt", 2, 90); add("buy", "chip", 30, 18); add("buy", "pharma", 55, 25); add("buy", "nord", 80, 60);
  add("buy", "haus", 140, 70); add("buy", "coin", 210, .8); add("buy", "schwelle", 240, 80);
  for (let m = 100; m < 990; m += 91) add("buy", "welt", m, 12, { fee: 0 });
  add("sell", "chip", 640, 6, { tax: 38 }); add("sell", "haus", 800, 30);
  const pay = (id, first, step, per) => { for (let o = first; o < 996; o += step) {
    const [date] = at(id, o), held = tx.filter(t => t.asset === id && t.date < date).reduce((s, t) => s + (t.type === "buy" ? t.shares : t.type === "sell" ? -t.shares : 0), 0);
    const amount = +(held * per).toFixed(2); if (amount) tx.push({ id: "d" + n++, pf: "p1", asset: id, type: "dividend", date, shares: 0, price: 0, amount, fee: 0, tax: +(amount * .185).toFixed(2) });
  } };
  pay("welt", 60, 91, .38); pay("schwelle", 300, 182, .45); pay("nord", 150, 365, 1.6); pay("pharma", 95, 365, 2.9); pay("haus", 180, 365, 1.1); pay("chip", 75, 91, .22);
  return { v: 1, demo: true, active: "all", portfolios: [{ id: "p1", name: "Beispieldepot" }], assets, tx, settings: { key: "", method: "fifo" } };
};
