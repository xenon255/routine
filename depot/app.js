{
"use strict";
const E = Engine, W = Papiere, { esc, lineChart, columnChart, hideTip } = Charts, $ = s => document.querySelector(s);
const KEY = "depotbuch-v1", framed = window.top !== window;
const nf = (o = {}) => new Intl.NumberFormat("de-DE", o);
const F = { eur: nf({ style: "currency", currency: "EUR" }), eur0: nf({ style: "currency", currency: "EUR", maximumFractionDigits: 0 }), pct: nf({ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }), n: nf({ maximumFractionDigits: 8 }), px: nf({ style: "currency", currency: "EUR", maximumFractionDigits: 4 }) };
const eur = v => F.eur.format(Math.abs(v) < .005 ? 0 : v), pct = v => F.pct.format(Math.abs(v) < .0005 ? 0 : v);
const sgn = (v, f) => (v > 0 && !/^[0,.\s€%]+$/.test(f(v)) ? "+" : "") + f(v), cl = v => v > .004 ? "up" : v < -.004 ? "down" : "", clp = v => v > .0004 ? "up" : v < -.0004 ? "down" : "";
const one = v => nf({ minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(v) < .05 ? 0 : v);
const day = s => { const [y, m, d] = (typeof s === "number" ? E.iso(s) : s).split("-"); return `${d}.${m}.${y}`; };
const TYPE = { buy: "Kauf", sell: "Verkauf", dividend: "Dividende" }, MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const CLASSES = ["Aktie", "ETF", "Fonds", "Krypto", "Anleihe", "Rohstoff"], uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const num = s => { s = String(s).trim().replace(/[\s€]/g, ""); if (!s) return 0; return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); };
const inp = v => v ? String(v).replace(".", ",") : "";

const VENUES = { TRADEGATE: "Tradegate", GETTEX: "gettex", XETR: "Xetra", FWB: "Frankfurt" };

/* ---------- Zustand ---------- */
const blank = () => ({ v: 1, auto: 1, active: "all", portfolios: [{ id: "p1", name: "Mein Depot" }], assets: {}, tx: [], settings: { key: "", method: "fifo", tv: false, tvx: "TRADEGATE" } });
// Prüft fremde Daten (Import, Speicher) Feld für Feld, übernimmt nur Bekanntes
function clean(d) {
  if (!d || d.v !== 1 || !Array.isArray(d.tx) || !Array.isArray(d.portfolios) || !d.portfolios.length || typeof d.assets !== "object") throw Error("Das ist keine Depotbuch-Sicherung.");
  const s = blank(), isD = x => /^\d{4}-\d\d-\d\d$/.test(x) && E.iso(E.dn(x)) === x, id = x => { if (!/^[\w-]{1,40}$/.test(x) || x === "__proto__") throw Error("Die Sicherung enthält ungültige Kennungen."); return String(x); }, fin = x => Number.isFinite(+x) ? +x : 0;
  s.portfolios = d.portfolios.map(p => ({ id: id(p.id), name: String(p.name || "Depot").slice(0, 60) }));
  for (const a of Object.values(d.assets)) {
    const p = {}; for (const [k, v] of Object.entries(a.p || {})) if (isD(k) && Number.isFinite(v) && v >= 0) p[k] = v;
    s.assets[id(a.id)] = { id: a.id, name: String(a.name || "Ohne Namen").slice(0, 120), isin: String(a.isin || ""), cls: CLASSES.includes(a.cls) ? a.cls : "Aktie", sector: String(a.sector || ""), region: String(a.region || ""), src: ["twelve", "gecko", "boerse"].includes(a.src) ? a.src : "manual", symbol: String(a.symbol || ""), p };
    if (isD(a.vl)) s.assets[a.id].vl = a.vl; if (a.chk) s.assets[a.id].chk = 1;
    // Stände von vor dem automatischen Börsenabgleich einmalig umstellen
    if (!d.auto && !a.symbol && s.assets[a.id].src === "manual" && W.isinOk(s.assets[a.id].isin)) s.assets[a.id].src = "boerse";
  }
  s.tx = d.tx.map(t => {
    if (!s.assets[t.asset] || !s.portfolios.some(p => p.id === t.pf) || !TYPE[t.type] || !isD(t.date) || (t.type !== "dividend" && !(t.shares > 0))) throw Error("Die Sicherung enthält eine ungültige Buchung.");
    return { id: id(t.id), pf: t.pf, asset: t.asset, type: t.type, date: t.date, shares: fin(t.shares), price: fin(t.price), amount: fin(t.amount), fee: fin(t.fee), tax: fin(t.tax) };
  });
  s.active = s.portfolios.some(p => p.id === d.active) ? d.active : "all";
  s.settings = { key: String(d.settings?.key || ""), method: d.settings?.method === "avg" ? "avg" : "fifo", tv: d.settings?.tv === true, tvx: VENUES[d.settings?.tvx] ? d.settings.tvx : "TRADEGATE" };
  if (d.demo) s.demo = true;
  if (d.fetched) s.fetched = fin(d.fetched);
  return s;
}
let S, broken = false;
try { const raw = localStorage.getItem(KEY); S = raw ? clean(JSON.parse(raw)) : demoState(); }
catch (e) { broken = true; S = demoState(); }
const ui = { range: "1J", mode: "wert", sort: "value", dir: -1, by: "asset", year: null, q: "", type: "" };
function save() {
  if (broken) { try { const r = localStorage.getItem(KEY); if (r) localStorage.setItem(KEY + "-defekt", r); } catch {} broken = false; }
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast("Speichern fehlgeschlagen: Der Browserspeicher ist voll oder gesperrt. Bitte sichere deine Daten."); }
}
let C; // abgeleitete Werte der aktuellen Ansicht
function compute() {
  const tx = S.active === "all" ? S.tx : S.tx.filter(t => t.pf === S.active), book = new E.Book(S.settings.method);
  E.sortTx(tx).forEach(t => book.apply(t));
  const s = E.series(tx, S.assets, E.today(), S.settings.method), total = s.value.at(-1) || 0;
  const pos = [...book.pos.values()].map(p => {
    const a = S.assets[p.asset], pts = E.pricePoints(a, tx), last = pts.at(-1), prev = pts.at(-2), price = last?.[1] || 0, value = p.shares * price;
    return { ...p, a, price, priceDay: last?.[0], value, gain: value - p.cost, gainPct: p.cost ? value / p.cost - 1 : 0, day: prev?.[1] ? price / prev[1] - 1 : 0, share: total ? value / total : 0 };
  });
  C = { tx, s, pos, open: pos.filter(p => p.shares > 0), total };
}
const commit = () => { save(); compute(); render(); };

/* ---------- Rahmen ---------- */
const VIEWS = { uebersicht: ["Übersicht", overview], dividenden: ["Dividenden", dividends], analyse: ["Analyse", analysis], buchungen: ["Buchungen", ledger], daten: ["Daten", data] };
const route = () => VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "uebersicht";
function render() {
  hideTip();
  const r = route();
  $("#nav").innerHTML = Object.entries(VIEWS).map(([k, v]) => `<a href="#${k}"${k === r ? ' aria-current="page"' : ""}>${v[0]}</a>`).join("");
  $("#pf").innerHTML = `<option value="all">Alle Depots</option>` + S.portfolios.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  $("#pf").value = S.active;
  $("#note").innerHTML = broken ? `<div><div class="wrap"><span>Deine gespeicherten Daten ließen sich nicht lesen. Du siehst das Beispieldepot; beim nächsten Speichern wird der alte Stand beiseitegelegt.</span></div></div>`
    : S.demo ? `<div><div class="wrap"><span>Beispieldepot mit erfundenen Wertpapieren und simulierten Kursen.</span><button data-act="start">Eigenes Depot starten</button></div></div>` : "";
  VIEWS[r][1]($("#view"));
}
const empty = (h, p) => `<section><div class="wrap empty"><h2>${h}</h2><p class="mut">${p}</p><div class="acts"><button class="primary" data-act="tx-new">Buchung erfassen</button><button data-act="csv">Importieren</button></div></div></section>`;
const seg = (act, cur, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join("")}</div>`;
const kpi = (l, v, sub = "", c = "") => `<div><dt>${l}</dt><dd class="${c}">${v}${sub ? `<small>${sub}</small>` : ""}</dd></div>`;

/* ---------- Übersicht ---------- */
const RANGES = [["1M", "1 M"], ["6M", "6 M"], ["YTD", "Lfd. Jahr"], ["1J", "1 J"], ["3J", "3 J"], ["MAX", "Max"]];
function rangeStart() {
  const n = E.iso(E.today()).split("-").map(Number), back = (y, m) => { const last = new Date(Date.UTC(n[0] - y, n[1] - m, 0)).getUTCDate(); return Math.round(Date.UTC(n[0] - y, n[1] - 1 - m, Math.min(n[2], last)) / 864e5); };
  const d = { "1M": () => back(0, 1), "6M": () => back(0, 6), YTD: () => E.dn(`${n[0] - 1}-12-31`), "1J": () => back(1, 0), "3J": () => back(3, 0), MAX: () => -Infinity }[ui.range]();
  return Math.max(-1, d - C.s.start);
}
function overview(el) {
  if (!C.s.value.length) { el.innerHTML = empty("Noch keine Buchungen", "Erfasse deinen ersten Kauf oder importiere PDF-Abrechnungen oder den CSV-Export deines Brokers. Danach siehst du hier Wert, Rendite und Aufteilung."); return; }
  const i0 = rangeStart(), p = E.period(C.s, i0), from = Math.max(i0, 0), sum = k => C.pos.reduce((s, x) => s + x[k], 0);
  const cost = sum("cost"), un = C.total - cost, name = ui.range === "MAX" || i0 < 0 ? "seit Beginn" : `seit ${day(C.s.start + i0)}`;
  const cols = [["name", "Position"], ["price", "Kurs"], ["shares", "Bestand"], ["cost", "Einstand"], ["value", "Wert"], ["share", "Anteil"], ["gain", "Kursgewinn"]];
  const val = x => ui.sort === "name" ? x.a.name.toLowerCase() : x[ui.sort], rows = [...C.open].sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * ui.dir), closed = C.pos.filter(x => !x.shares);
  el.innerHTML = `<div class="band hero"><div class="wrap">
    <h1 class="mut" style="font-size:16px;font-weight:500">Depotwert</h1><div class="big">${eur(C.total)}</div>
    <div class="delta"><span class="${cl(p.gain)}">${sgn(p.gain, eur)} (${sgn(p.twr, pct)})</span> <span class="mut">${name}</span></div>
    <div class="ctrl">${seg("range", ui.range, RANGES)}${seg("mode", ui.mode, [["wert", "Wert"], ["rendite", "Rendite"]])}</div>
    ${ui.mode === "wert" ? `<div class="legend mut"><span><i style="background:var(--apri)"></i>Depotwert</span><span><i style="background:#b79cc4"></i>Einstandswert</span></div>` : ""}
    <svg class="chart" id="main" tabindex="0" role="img" aria-label="Verlauf ${name}: Gewinn ${eur(p.gain)}, Rendite ${pct(p.twr)}. Mit den Pfeiltasten einzelne Tage ablesen."></svg>
    <dl class="kpis">${kpi("Kursgewinn offen", sgn(un, eur), cost ? sgn(un / cost, pct) + " auf den Einstand" : "", cl(un))}${kpi("Realisiert", sgn(sum("realized"), eur), "seit Beginn, nach Gebühren", cl(sum("realized")))}${kpi("Dividenden", eur(sum("dividends")), "seit Beginn, vor Steuern")}${kpi("Gezahlte Steuern", eur(sum("tax")), "seit Beginn, dazu Gebühren " + eur(sum("fees")))}${kpi("Interner Zinsfuß", p.irr === null ? "–" : sgn(p.irr, pct), p.irr === null ? "erst ab einem Jahr" : "pro Jahr, " + name)}</dl>
  </div></div>
  <section><div class="wrap"><div class="head"><h2>Positionen</h2>${feedInfo()}</div>
    <div class="scroll"><table class="hold"><thead><tr>${cols.map(([k, l]) => `<th aria-sort="${ui.sort === k ? (ui.dir > 0 ? "ascending" : "descending") : "none"}"><button data-act="sort" data-v="${k}">${l}${ui.sort === k ? (ui.dir > 0 ? " ↑" : " ↓") : ""}</button></th>`).join("")}</tr></thead><tbody>
    ${rows.map(x => `<tr><td class="name"><button class="link" data-act="asset" data-v="${esc(x.asset)}">${esc(x.a.name)}</button><small>${esc(x.a.cls)}<span class="mob">, ${F.px.format(x.price)} <span class="${clp(x.day)}">${sgn(x.day, pct)}</span></span></small></td><td class="opt">${F.px.format(x.price)}<small class="${clp(x.day)}">${sgn(x.day, pct)}</small></td><td class="opt">${F.n.format(x.shares)}</td><td class="opt">${eur(x.cost)}<small>${F.px.format(x.cost / x.shares)} je Stück</small></td><td>${eur(x.value)}</td><td class="opt">${pct(x.share)}</td><td class="${cl(x.gain)}">${sgn(x.gain, eur)}<small class="${cl(x.gain)}">${sgn(x.gainPct, pct)}</small></td></tr>`).join("") || `<tr><td colspan="7" class="mut">Alle Positionen sind verkauft.</td></tr>`}
    </tbody></table></div>
    ${closed.length ? `<p class="mut sm" style="margin-top:16px">Vollständig verkauft: ${closed.map(x => `<button class="link" data-act="asset" data-v="${esc(x.asset)}">${esc(x.a.name)}</button> (${sgn(x.realized + x.dividends - x.tax, eur)})`).join(", ")}</p>` : ""}
  </div></section>${allocation()}`;
  const o = { start: C.s.start + from, surface: "var(--band)", grid: "var(--bandline)" };
  if (ui.mode === "wert") lineChart($("#main"), { ...o, lines: [{ name: "Depotwert", data: C.s.value.slice(from), color: "var(--apri)", area: 1 }, { name: "Einstandswert", data: C.s.cost.slice(from), color: "#b79cc4" }], fmt: eur, axis: v => F.eur0.format(v) });
  else lineChart($("#main"), { ...o, lines: [{ name: "Rendite", data: (i0 >= 0 ? [0] : []).concat(E.twr(C.s, i0)), color: "var(--apri)" }], fmt: v => sgn(v, pct), axis: v => nf({ style: "percent", maximumFractionDigits: 1 }).format(v), zero: 1 });
}
function allocation() {
  if (!C.open.length || !C.total) return "";
  const m = {}; for (const x of C.open) { const k = ui.by === "asset" ? x.a.name : x.a[ui.by] || "Nicht zugeordnet"; m[k] = (m[k] || 0) + x.value; }
  const rows = Object.entries(m).sort((a, b) => b[1] - a[1]), max = rows[0][1];
  return `<section><div class="wrap"><div class="head"><h2>Aufteilung</h2>${seg("by", ui.by, [["asset", "Position"], ["cls", "Klasse"], ["sector", "Sektor"], ["region", "Region"]])}</div>
  <div class="bars">${rows.map(([k, v]) => `<div><b>${esc(k)}</b><span>${pct(v / C.total)} <span class="mut sm">${eur(v)}</span></span><i style="width:${v / max * 100}%"></i></div>`).join("")}</div></div></section>`;
}

/* ---------- Dividenden ---------- */
function dividends(el) {
  const net = t => t.amount - (t.fee || 0) - (t.tax || 0), list = C.tx.filter(t => t.type === "dividend");
  if (!list.length) { el.innerHTML = empty("Noch keine Dividenden", "Sobald du Ausschüttungen erfasst, siehst du hier Monate im Jahresvergleich und eine Hochrechnung für die nächsten zwölf Monate."); return; }
  const now = +E.iso(E.today()).slice(0, 4), years = [...new Set(list.map(t => +t.date.slice(0, 4)))].sort((a, b) => b - a), y = years.includes(ui.year) ? ui.year : years[0];
  const mon = Y => MON.map((_, i) => list.filter(t => t.date.startsWith(`${Y}-${String(i + 1).padStart(2, "0")}`)).reduce((s, t) => s + t.amount, 0)), tot = Y => list.filter(t => +t.date.slice(0, 4) === Y).reduce((s, t) => s + t.amount, 0);
  const fc = E.forecast(C.tx).sort((a, b) => a.day - b.day), fsum = fc.reduce((s, x) => s + x.amount, 0), cost = C.open.reduce((s, x) => s + x.cost, 0);
  const cur = mon(y), prev = mon(y - 1), has = prev.some(v => v), top = {}; list.forEach(t => top[t.asset] = (top[t.asset] || 0) + t.amount);
  const tr = Object.entries(top).sort((a, b) => b[1] - a[1]);
  el.innerHTML = `<section><div class="wrap"><div class="head"><h1>Dividenden</h1>${seg("year", String(y), years.map(v => [String(v), v]))}</div>
    <dl class="kpis" style="margin-bottom:24px">${kpi(`Erhalten ${y}${y === now ? " bisher" : ""}`, eur(tot(y)), has ? `${y - 1}: ${eur(tot(y - 1))}` : "vor Steuern")}${kpi("Erwartet, nächste 12 Monate", eur(fsum), `im Schnitt ${eur(fsum / 12)} pro Monat`)}${kpi("Rendite auf den Einstand", cost ? pct(fsum / cost) : "–", C.total ? `${pct(fsum / C.total)} auf den Depotwert` : "")}${kpi("Insgesamt erhalten", eur(list.reduce((s, t) => s + t.amount, 0)), `netto ${eur(list.reduce((s, t) => s + net(t), 0))}`)}</dl>
    ${has ? `<div class="legend mut"><span><i class="box" style="background:var(--s2)"></i>${y - 1}</span><span><i class="box" style="background:var(--s1)"></i>${y}</span></div>` : ""}
    <svg class="chart low" id="div" role="img" aria-label="Dividenden je Monat ${y}: ${cur.map((v, i) => `${MON[i]} ${eur(v)}`).join(", ")}"></svg></div></section>
  <section><div class="wrap two"><div><div class="head"><h2>Erwartete Zahlungen</h2></div>${fc.length ? `<table><thead><tr><th>Um den</th><th class="l">Position</th><th>Brutto</th></tr></thead><tbody>${fc.slice(0, 12).map(x => `<tr><td>${day(x.day)}</td><td class="l name">${esc(S.assets[x.asset].name)}</td><td>${eur(x.amount)}</td></tr>`).join("")}</tbody></table>` : ""}
    <p class="mut sm" style="margin-top:12px">Hochgerechnet aus den Ausschüttungen der letzten zwölf Monate und deinem heutigen Bestand. Keine angekündigten Termine.${fc.length > 12 ? ` ${fc.length - 12} weitere Zahlungen sind in der Summe enthalten.` : ""}</p></div>
  <div><div class="head"><h2>Beiträge je Position</h2></div><div class="bars">${tr.map(([k, v]) => `<div><b>${esc(S.assets[k].name)}</b><span>${eur(v)}</span><i style="width:${v / tr[0][1] * 100}%"></i></div>`).join("")}</div></div></div></section>`;
  columnChart($("#div"), { groups: MON, sets: [...(has ? [{ name: y - 1, color: "var(--s2)", data: prev }] : []), { name: y, color: "var(--s1)", data: cur }], fmt: eur, axis: v => F.eur0.format(v) });
}

/* ---------- Analyse ---------- */
function analysis(el) {
  if (!C.s.value.length) { el.innerHTML = empty("Noch nichts zu analysieren", "Monatsrenditen und Gewinnbeiträge entstehen aus deinen Buchungen und Kursen."); return; }
  const m = E.monthly(C.s), all = Object.values(m).flat().filter(v => v !== null), pall = E.period(C.s), big = Math.max(.02, ...all.map(Math.abs)), ys = Object.keys(m).sort().reverse();
  const hhi = C.open.reduce((s, x) => s + x.share ** 2, 0), total = x => x.gain + x.realized + x.dividends - x.tax, rows = [...C.pos].sort((a, b) => total(b) - total(a));
  const tint = v => `background:color-mix(in srgb,${v < 0 ? "var(--s2)" : "var(--s1)"} ${Math.round(Math.min(1, Math.abs(v) / big) * 50)}%,var(--soft))`;
  el.innerHTML = `<section><div class="wrap"><div class="head"><h1>Analyse</h1></div><dl class="kpis">${kpi("Zeitgewichtete Rendite", sgn(pall.twr, pct), "seit Beginn, nach Kosten und Steuern", clp(pall.twr))}${kpi("Größter Rückgang", pct(E.drawdown(C.s)), "vom vorherigen Hoch")}${kpi("Positive Monate", `${all.filter(v => v > 0).length} von ${all.length}`)}${kpi("Größte Position", C.open.length ? pct(Math.max(...C.open.map(x => x.share))) : "–", hhi ? `streut wie ${nf({ maximumFractionDigits: 1 }).format(1 / hhi)} gleich große` : "")}</dl></div></section>
  <section><div class="wrap"><div class="head"><h2>Monatsrenditen</h2><span class="mut sm">Violett: Gewinn, Orange: Verlust, in Prozent</span></div><div class="scroll"><table class="heat" style="min-width:760px"><thead><tr><th>Jahr</th>${MON.map(x => `<th>${x}</th>`).join("")}<th>Gesamt</th></tr></thead><tbody>${ys.map(y => { const t = m[y].reduce((f, v) => f * (1 + (v || 0)), 1) - 1; return `<tr><td>${y}</td>${m[y].map(v => v === null ? "<td></td>" : `<td style="${tint(v)}">${sgn(v * 100, one)}</td>`).join("")}<td><b>${sgn(t * 100, one)}</b></td></tr>`; }).join("")}</tbody></table></div></div></section>
  <section><div class="wrap"><div class="head"><h2>Wer hat zum Gewinn beigetragen?</h2></div><div class="scroll"><table><thead><tr><th>Position</th><th>Gesamt</th><th>Kursgewinn</th><th>Realisiert</th><th>Dividenden</th><th>Steuern</th></tr></thead><tbody>${rows.map(x => `<tr><td class="name"><button class="link" data-act="asset" data-v="${esc(x.asset)}">${esc(x.a.name)}</button></td><td class="${cl(total(x))}"><b>${sgn(total(x), eur)}</b></td><td>${sgn(x.gain, eur)}</td><td>${sgn(x.realized, eur)}</td><td>${eur(x.dividends)}</td><td>${eur(-x.tax)}</td></tr>`).join("")}</tbody></table></div></div></section>`;
}

/* ---------- Buchungen ---------- */
function ledger(el) {
  if (!C.tx.length) { el.innerHTML = empty("Noch keine Buchungen", "Käufe, Verkäufe und Dividenden erscheinen hier als Liste."); return; }
  el.innerHTML = `<section><div class="wrap"><div class="head"><h1>Buchungen</h1><div class="acts"><button data-act="csv">Importieren</button><button data-act="csv-out">CSV exportieren</button></div></div>
  <div class="head"><input id="q" type="search" placeholder="Name oder ISIN suchen" aria-label="Buchungen durchsuchen" value="${esc(ui.q)}">${seg("type", ui.type, [["", "Alle"], ...Object.entries(TYPE)])}</div><div id="rows"></div></div></section>`;
  ledgerRows();
}
function ledgerRows() {
  const q = ui.q.trim().toLowerCase(), list = E.sortTx(C.tx).reverse().filter(t => (!ui.type || t.type === ui.type) && (!q || (S.assets[t.asset].name + " " + S.assets[t.asset].isin).toLowerCase().includes(q))), max = ui.more ? list.length : 100;
  $("#rows").innerHTML = list.length ? `<div class="scroll"><table class="hold"><thead><tr><th>Position</th><th class="l">Datum</th><th>Stück</th><th>Kurs</th><th>Gebühr</th><th>Steuer</th><th>Betrag</th></tr></thead><tbody>${list.slice(0, max).map(t => `<tr><td class="name"><button class="link" data-act="tx-edit" data-v="${esc(t.id)}">${esc(S.assets[t.asset].name)}</button><small>${TYPE[t.type]}${S.portfolios.length > 1 ? ", " + esc(S.portfolios.find(p => p.id === t.pf).name) : ""}</small></td><td class="l">${day(t.date)}</td><td class="opt">${t.shares ? F.n.format(t.shares) : ""}</td><td class="opt">${t.type === "dividend" ? "" : F.px.format(t.price)}</td><td class="opt">${t.fee ? eur(t.fee) : ""}</td><td class="opt">${t.tax ? eur(t.tax) : ""}</td><td>${sgn(E.outflow(t) - E.inflow(t), eur)}</td></tr>`).join("")}</tbody></table></div>${list.length > max ? `<p style="margin-top:16px"><button data-act="more">Alle ${list.length} anzeigen</button></p>` : ""}` : `<p class="mut">Keine Buchung passt zu diesem Filter.</p>`;
}

/* ---------- Daten & Einstellungen ---------- */
function data(el) {
  const all = Object.values(S.assets), live = all.filter(a => ["twelve", "gecko"].includes(a.src) && a.symbol).length, auto = all.filter(a => a.src === "boerse").length;
  el.innerHTML = `<section><div class="wrap stackv"><h1>Daten</h1><p class="mut" style="max-width:65ch">Alles liegt nur in diesem Browser. Löschst du die Browserdaten, ist auch dein Depot weg. Lege deshalb regelmäßig eine Sicherung an.</p></div></section>
  <section><div class="wrap two"><div class="stackv"><h2>Kurse</h2>${framed ? `<p class="mut">In dieser Vorschau sind Kursabrufe gesperrt. Kurse kannst du in der Detailansicht jeder Position von Hand eintragen.</p>` : `<p>${auto} ${auto === 1 ? "Position läuft" : "Positionen laufen"} automatisch über Börsenkurse, ${live} über andere Quellen.</p>
    <p class="mut sm">Aktien und ETFs bekommen den letzten Kurs von Xetra, Tradegate oder Börse Frankfurt, mindestens 15 Minuten verzögert. Die App lädt dafür die Kursliste aller Wertpapiere, niemand erfährt also, welche du besitzt. Krypto kommt von CoinGecko; dort sind die Namen deiner Coins sichtbar, nicht die Mengen.</p>
    <p class="mut sm">Datenquelle: Deutsche Börse AG, verzögerte Handelsdaten.</p>
    <label class="check"><input type="checkbox" id="tv"${S.settings.tv ? " checked" : ""}><span>Kursdiagramme von TradingView laden. TradingView erfährt dabei, welches Wertpapier du gerade ansiehst, aber nicht deine Stückzahlen.</span></label>
    <details><summary>Twelve Data als weitere Quelle</summary><label style="margin-top:10px">Schlüssel<input id="key" type="password" autocomplete="off" value="${esc(S.settings.key)}"></label></details>
    <div class="acts" style="justify-content:start"><button data-act="fetch">Kurse jetzt abrufen</button></div><p class="mut sm">${feedText()}</p>`}</div>
  <div class="stackv"><h2>Berechnung</h2><label>Einstandswert bei Verkäufen<select id="method"><option value="fifo">FIFO: zuerst gekauft, zuerst verkauft</option><option value="avg">Durchschnittskurs</option></select></label><p class="mut sm">Deutsche Depotbanken rechnen nach FIFO. Alle Beträge sind in Euro.</p></div></div></section>
  <section><div class="wrap two"><div class="stackv"><h2>Depots</h2>${S.portfolios.map(p => `<div class="acts" style="justify-content:space-between"><span>${esc(p.name)} <span class="mut sm">${S.tx.filter(t => t.pf === p.id).length} Buchungen</span></span><button data-act="pf-edit" data-v="${esc(p.id)}">Bearbeiten</button></div>`).join("")}<div><button data-act="pf-edit" data-v="">Depot anlegen</button></div></div>
  <div class="stackv"><h2>Sicherung</h2><div class="acts" style="justify-content:start"><button data-act="backup">Sicherung erstellen</button><button data-act="restore">Sicherung einspielen</button><button data-act="csv">Importieren</button></div><div><button class="danger" data-act="wipe">Alle Daten löschen</button></div></div></div></section>`;
  $("#method").value = S.settings.method;
}

/* ---------- Dialoge ---------- */
const dlg = $("#dlg");
let submit = null;
function open(title, body, fn) {
  submit = fn || null;
  dlg.innerHTML = `<form method="dialog" novalidate><h2 id="dlgTitle">${esc(title)}</h2>${body}</form>`;
  if (!dlg.open) dlg.showModal();
}
const fail = m => { $("#err").textContent = m; };
const buttons = (ok, del = "") => `<p class="err" id="err" role="alert"></p><div class="acts">${del}<button type="button" data-act="close">Abbrechen</button><button class="primary" type="submit">${ok}</button></div>`;
let timer;
function toast(msg, undo) { $("#toast").innerHTML = `<div><span>${esc(msg)}</span>${undo ? `<button>Rückgängig</button>` : ""}</div>`; if (undo) $("#toast button").onclick = () => { $("#toast").innerHTML = ""; undo(); }; clearTimeout(timer); timer = setTimeout(() => $("#toast").innerHTML = "", undo ? 9000 : 6000); }
const undoable = (msg, fn) => { const old = JSON.stringify(S); fn(); commit(); toast(msg, () => { S = JSON.parse(old); commit(); }); };

/* ---------- Wertpapiere: Verzeichnis, Suche, Börsenkurse ---------- */
let dirLoad;
const directory = () => dirLoad ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "wertpapiere.js"; s.onload = () => { W.laden(window.WERTPAPIERE); delete window.WERTPAPIERE; ok(); }; s.onerror = () => { dirLoad = null; s.remove(); no(Error("Verzeichnis nicht ladbar")); }; document.head.append(s); });
const newAsset = w => ({ id: uid(), name: w.name, isin: w.isin || "", cls: w.cls, sector: w.sector || "", region: w.region || "", src: w.coin ? "gecko" : "boerse", symbol: w.coin || "", p: {}, chk: 1 });
const known = w => Object.values(S.assets).find(a => w.coin ? a.src === "gecko" && a.symbol === w.coin : a.isin === w.isin);
// Auswahllisten; ein abweichender alter Eintrag bleibt als eigene Option erhalten
const picks = (id, v) => {
  const lands = Object.values(W.LAENDER), none = "<option value=\"\">Nicht zugeordnet</option>";
  const own = (x, l) => x && !l.includes(x) ? `<option selected>${esc(x)}</option>` : "", sel = (x, l) => l.map(y => `<option${y === x ? " selected" : ""}>${esc(y)}</option>`).join("");
  return `<label>Sektor<select id="${id}Sec">${none}${own(v.sector, W.SEKTOREN)}${sel(v.sector, W.SEKTOREN)}</select></label><label>Region<select id="${id}Reg">${none}${own(v.region, [...W.REGIONEN, ...lands])}<optgroup label="Regionen">${sel(v.region, W.REGIONEN)}</optgroup><optgroup label="Länder">${sel(v.region, lands)}</optgroup></select></label>`;
};
// Fehlende Angaben bestehender Positionen einmalig aus dem Verzeichnis ergänzen; Eigenes bleibt unverändert
async function enrich() {
  const open = Object.values(S.assets).filter(a => !a.chk && a.isin && !a.sector && !a.region); if (!open.length || S.demo) return;
  try { await directory(); } catch { return; }
  for (const { id } of open) { const a = S.assets[id], w = a && W.isin(a.isin); if (!a) continue; a.chk = 1; if (w) Object.assign(a, { sector: a.sector || w.sector, region: a.region || w.region, cls: a.cls === "Aktie" ? w.cls : a.cls }); }
  save(); compute(); if (dlg.open) dirty = true; else render();
}
// ISIN prüfen: Prüfziffer, dann Verzeichnis, dann offene Kennungssuche im Netz
async function checkIsin(i) {
  if (!W.isinOk(i)) return { why: "Diese ISIN ist ungültig, bitte auf Tippfehler prüfen." };
  try { await directory(); } catch {}
  const w = W.isin(i); if (w) return { hit: w };
  if (framed) return { why: "Diese ISIN steht nicht im Verzeichnis. Die Online-Prüfung ist in der Vorschau gesperrt." };
  try { const hit = W.ausKennung(await getJSON(`https://api.eulerpool.com/api/1/identifiers?ids=${i}`), i); return hit ? { hit } : { why: "Zu dieser ISIN wurde kein Wertpapier gefunden." }; }
  catch { return { why: "Die ISIN ließ sich gerade nicht prüfen. Bitte später noch einmal versuchen." }; }
}

// Suchfeld mit Trefferliste; nur ein gewählter Treffer zählt
function finder(box, changed) {
  let pick = null, hits = [], cur = -1, run = 0, note = "";
  const px = w => { const q = quote(w.isin); return q ? F.px.format(q.p) : ""; };
  function search(v = "") {
    pick = null; hits = []; cur = -1; note = "";
    box.innerHTML = `<label>Name, ISIN oder Kürzel<input id="wQ" role="combobox" aria-expanded="false" aria-controls="wL" aria-autocomplete="list" autocomplete="off" spellcheck="false" maxlength="80" value="${esc(v)}" placeholder="z. B. Apple oder IE00B4L5Y983"></label><div id="wOut"></div>`;
    const q = $("#wQ"); q.oninput = go;
    q.onkeydown = e => {
      if (["ArrowDown", "ArrowUp"].includes(e.key) && hits.length) { e.preventDefault(); cur = (cur + (e.key === "ArrowDown" ? 1 : hits.length - (cur < 0 ? 0 : 1))) % hits.length; list(); $("#w" + cur).scrollIntoView({ block: "nearest" }); }
      else if (e.key === "Enter") { e.preventDefault(); if (hits.length) choose(hits[Math.max(cur, 0)]); }
      else if (e.key === "Escape" && hits.length) { e.preventDefault(); hits = []; note = ""; list(); }
    };
    if (v) go();
  }
  async function go() {
    const my = ++run, v = $("#wQ").value.trim(), code = v.toUpperCase().replace(/\s/g, ""); fail(""); cur = -1;
    if (v.length < 2) { hits = []; note = ""; return list(); }
    try { await directory(); } catch { if (my === run) { hits = []; note = "Das Wertpapierverzeichnis ließ sich nicht laden. Bitte prüfe die Verbindung."; list(); } return; }
    if (my !== run || !$("#wQ")) return;
    hits = W.suche(v, FEED?.k); note = "";
    if (!hits.length && /^[A-Z]{2}[A-Z0-9]{10}$/.test(code)) {
      note = "ISIN wird geprüft …"; list(); const r = await checkIsin(code); if (my !== run || !$("#wQ")) return;
      hits = r.hit ? [r.hit] : []; note = r.why || "";
    } else if (!hits.length) note = "Kein börsengehandeltes Wertpapier gefunden. Mit der ISIN klappt es am sichersten.";
    list();
  }
  function list() {
    const q = $("#wQ"); q.setAttribute("aria-expanded", String(!!hits.length)); if (cur >= 0) q.setAttribute("aria-activedescendant", "w" + cur); else q.removeAttribute("aria-activedescendant");
    $("#wOut").innerHTML = (hits.length ? `<ul class="hits" id="wL" role="listbox" aria-label="Treffer">${hits.map((w, i) => `<li role="option" id="w${i}" data-i="${i}" aria-selected="${i === cur}"><b>${esc(w.name)}</b><span>${px(w)}</span><small>${[w.cls, w.isin, W.zeigen(w.sym), w.region].filter(Boolean).map(esc).join(" · ")}</small></li>`).join("")}</ul>` : "") + (note ? `<p class="mut sm" role="status" style="margin-top:6px">${esc(note)}</p>` : "")
      + (q.value.trim().length > 1 && !framed ? `<p style="margin-top:8px"><button type="button" id="wC">In Kryptowährungen suchen</button></p>` : "");
    box.querySelectorAll("li").forEach(l => l.onclick = () => choose(hits[+l.dataset.i])); if ($("#wC")) $("#wC").onclick = coins;
  }
  async function coins() {
    const my = ++run, v = $("#wQ").value.trim(); hits = []; note = "CoinGecko wird durchsucht …"; list();
    try { const j = await getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(v)}`); if (my !== run || !$("#wQ")) return; hits = (j.coins || []).slice(0, 8).map(c => ({ coin: String(c.id), isin: "", name: String(c.name).slice(0, 120), sym: String(c.symbol || ""), cls: "Krypto", sector: "Krypto", region: "Welt" })); note = hits.length ? "" : "Keine Kryptowährung gefunden."; }
    catch { if (my !== run || !$("#wQ")) return; note = "CoinGecko ist gerade nicht erreichbar."; }
    list();
  }
  function choose(w) {
    run++; pick = { ...w }; const old = known(w), q = quote(w.isin);
    box.innerHTML = `<div class="card"><div class="head"><div><b>${esc(w.name)}</b><br><span class="mut sm">${[w.cls, w.isin && "ISIN " + w.isin, W.zeigen(w.sym)].filter(Boolean).map(esc).join(" · ")}</span>${q ? `<br><span class="sm">${F.px.format(q.p)} <span class="mut">${when(q.ms)}</span></span>` : w.coin ? "" : `<br><span class="mut sm">Derzeit kein Börsenkurs vorhanden</span>`}</div><button type="button" id="wX">Ändern</button></div>
      ${old ? `<p class="mut sm">Dieses Wertpapier ist schon in deinem Depot, die Buchung wird dort ergänzt.</p>` : `<div class="grid">${picks("w", w)}</div>`}</div>`;
    $("#wX").onclick = () => { const n = w.name; search(n); $("#wQ").focus(); $("#wQ").select(); changed(null); };
    if (!old) { $("#wSec").onchange = e => pick.sector = e.target.value; $("#wReg").onchange = e => pick.region = e.target.value; }
    fail(""); $("#wX").focus(); changed(pick);
  }
  search(); directory().catch(() => {});
  if (!FEED) refresh(true).then(() => { if (!FEED || !box.isConnected) return; if (pick) changed(pick); else if (hits.length) list(); });
  return { pick: () => pick };
}

// Kursliste des Kursjobs (Branch „kurse“). Enthält alle gehandelten Wertpapiere, der Abruf verrät also keine Bestände.
const FEEDURL = "https://raw.githubusercontent.com/xenon255/routine/kurse/";
let FEED = null, feedAt = 0, feedErr = "", feeding = null, dirty = false;
const quote = i => { const x = i && FEED?.k && Object.hasOwn(FEED.k, i) ? FEED.k[i] : null; return x ? { p: x[0], ms: x[1] * 6e4 } : null; };
const when = ms => { const d = new Date(ms), t = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }); return E.iso(E.today()) === E.iso(Math.floor(ms / 864e5)) ? `heute, ${t} Uhr` : `${d.toLocaleDateString("de-DE")}, ${t} Uhr`; };
const stamp = (a, d) => { const q = a.src === "boerse" && quote(a.isin); return q && Math.floor(q.ms / 864e5) === d ? `Börse, ${when(q.ms)}` : `vom ${day(d)}`; };
const feedText = () => FEED ? `Börsenkurse Stand ${when(Date.parse(FEED.stand + "Z"))}` : feedErr ? `Börsenkurse: ${esc(feedErr)}` : "Börsenkurse werden geladen …";
const feedInfo = () => S.demo || framed ? `<span class="mut sm">Kursstand je Position in der Detailansicht</span>` : `<span class="fresh sm"><span class="mut">${feedText()}</span><button data-act="fetch">Aktualisieren</button></span>`;
async function refresh(force) {
  if (framed) return;
  if (feeding) { await feeding; if (!force) return; }
  if (!force && Date.now() - feedAt < 5 * 6e4) return;
  feedAt = Date.now(); feeding = load().finally(() => feeding = null); return feeding;
}
async function load() {
  let hit = false;
  try {
    const j = await getJSON(FEEDURL + "kurse.json", { cache: "no-cache" }); if (j.v !== 1 || !j.k) throw Error("Unerwartetes Format");
    FEED = j; feedErr = ""; hit = true;
    const mine = () => Object.values(S.assets).filter(a => a.src === "boerse" && a.isin);
    if (j.vt && mine().some(a => a.vl !== j.vt)) try { // Schlusskurse seit dem letzten Besuch nachtragen
      const v = await getJSON(FEEDURL + "verlauf.json", { cache: "no-cache" });
      for (const a of mine()) { (Object.hasOwn(v.k, a.isin) ? v.k[a.isin] : []).forEach((p, i) => { if (p > 0 && (a.p[v.tage[i]] === undefined || a.vl && v.tage[i] > a.vl)) a.p[v.tage[i]] = p; }); a.vl = v.tage.at(-1); }
    } catch {}
    for (const a of mine()) { const q = quote(a.isin); if (q) a.p[E.iso(Math.floor(q.ms / 864e5))] = q.p; }
  } catch (e) { feedErr = e.message === "Fehler 404" ? "noch keine Kursliste vorhanden" : "gerade nicht erreichbar"; }
  const coins = Object.values(S.assets).filter(a => a.src === "gecko" && a.symbol);
  if (coins.length) try {
    const j = await getJSON(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent([...new Set(coins.map(a => a.symbol))].join(","))}&vs_currencies=eur`);
    for (const { id, symbol } of coins) if (S.assets[id] && j[symbol]?.eur > 0) { S.assets[id].p[E.iso(E.today())] = j[symbol].eur; hit = true; }
  } catch {}
  if (hit) { save(); compute(); }
  if (dlg.open) dirty = true; else render();
}

function txDialog(t, asset) {
  const e = t || { type: "buy", date: E.iso(E.today()), asset: asset || "", pf: S.active === "all" ? S.portfolios[0].id : S.active }, as = Object.values(S.assets).sort((a, b) => a.name.localeCompare(b.name, "de"));
  open(t ? "Buchung bearbeiten" : "Buchung erfassen", `<div class="grid">
    <label>Art<select id="fType">${Object.entries(TYPE).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label><label>Datum<input id="fDate" type="date" max="${E.iso(E.today())}" value="${e.date}"></label>
    ${S.portfolios.length > 1 ? `<label>Depot<select id="fPf">${S.portfolios.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>` : ""}</div>
    <label>Wertpapier<select id="fAsset"><option value="">Neues Wertpapier suchen</option>${as.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select></label>
    <fieldset id="fNew" class="stackv"><div id="fFind"></div></fieldset>
    <div class="grid"><label data-for="trade">Stück<input id="fShares" inputmode="decimal" value="${inp(e.shares)}"></label><label data-for="trade">Kurs in €<input id="fPrice" inputmode="decimal" value="${inp(e.price)}"></label><label data-for="dividend">Bruttobetrag in €<input id="fAmount" inputmode="decimal" value="${inp(e.amount)}"></label><label>Gebühr in €<input id="fFee" inputmode="decimal" value="${inp(e.fee)}"></label><label>Steuer in €<input id="fTax" inputmode="decimal" value="${inp(e.tax)}"></label></div>
    ${buttons("Speichern", t ? `<button type="button" class="danger" data-act="tx-del" data-v="${esc(t.id)}">Löschen</button>` : "")}`, () => {
    const g = id => $(id).value, type = g("#fType"), n = { id: t?.id || uid(), pf: $("#fPf")?.value || e.pf, asset: g("#fAsset"), type, date: g("#fDate"), shares: 0, price: 0, amount: 0, fee: num(g("#fFee")), tax: num(g("#fTax")) };
    if (!n.date || E.dn(n.date) > E.today()) return fail("Bitte ein Datum bis heute angeben.");
    if (E.dn(n.date) < E.dn("1950-01-01")) return fail("Bitte das Jahr prüfen.");
    if (type === "dividend") { n.amount = num(g("#fAmount")); if (!(n.amount > 0)) return fail("Bitte einen Bruttobetrag über 0 angeben."); }
    else { n.shares = num(g("#fShares")); n.price = num(g("#fPrice")); if (!(n.shares > 0)) return fail("Bitte eine Stückzahl über 0 angeben."); if (!(n.price >= 0) || !g("#fPrice").trim()) return fail("Bitte einen Kurs angeben."); }
    if (!(n.fee >= 0) || !Number.isFinite(n.tax)) return fail("Gebühr oder Steuer ist keine gültige Zahl.");
    let fresh; if (!n.asset) {
      const w = find.pick(); if (!w) return fail("Bitte das Wertpapier suchen und einen Treffer auswählen.");
      const old = known(w); if (old) n.asset = old.id; else { fresh = newAsset(w); n.asset = fresh.id; }
    }
    const next = S.tx.filter(x => x.id !== n.id).concat(n);
    if (oversold(next).length > oversold(S.tx).length) return fail("Damit würdest du mehr Stücke verkaufen, als zu diesem Zeitpunkt im Depot liegen.");
    if (fresh) S.assets[fresh.id] = fresh;
    S.tx = next; dlg.close(); commit(); toast("Buchung gespeichert."); if (fresh) { refresh(true); if (fresh.src === "gecko") fetchPrices(true); }
  });
  $("#fType").value = e.type; $("#fAsset").value = e.asset; if ($("#fPf")) $("#fPf").value = e.pf;
  const sync = () => { const d = $("#fType").value === "dividend"; dlg.querySelectorAll("[data-for]").forEach(l => l.hidden = (l.dataset.for === "dividend") !== d); $("#fNew").hidden = !!$("#fAsset").value; };
  $("#fType").onchange = $("#fAsset").onchange = sync;
  // Heutiger Kurs als Vorschlag, solange das Feld leer ist oder noch der vorige Vorschlag darin steht
  let hint = ""; const find = finder($("#fFind"), w => { const p = w && quote(w.isin)?.p; if ($("#fPrice").value !== hint) return; hint = p && $("#fDate").value === E.iso(E.today()) ? inp(p) : ""; $("#fPrice").value = hint; });
  sync();
}
const oversold = tx => S.portfolios.flatMap(p => E.validate(tx.filter(t => t.pf === p.id)));

function assetDialog(id) {
  let a = S.assets[id]; const x = C.pos.find(p => p.asset === id), txs = E.sortTx(C.tx.filter(t => t.asset === id)), pts = E.pricePoints(a, txs), first = pts[0]?.[0], n = first === undefined ? 0 : E.today() - first + 1;
  const daily = []; for (let i = 0, k = 0; i < n; i++) { while (k + 1 < pts.length && pts[k + 1][0] <= first + i) k++; daily.push(pts[k][1]); }
  const marks = txs.filter(t => t.type !== "dividend").map(t => ({ i: E.dn(t.date) - first, up: t.type === "buy", label: `${TYPE[t.type]}: ${F.n.format(t.shares)} Stück zu ${F.px.format(t.price)}` }));
  open(a.name, `<p class="mut sm">${[a.isin, a.cls, a.sector, a.region].filter(Boolean).map(esc).join(", ")}${pts.length ? `` : ""}</p>
    ${pts.length ? `<p class="now"><b>${F.px.format(pts.at(-1)[1])}</b>${pts.at(-2)?.[1] ? ` <span class="${clp(pts.at(-1)[1] / pts.at(-2)[1] - 1)}">${sgn(pts.at(-1)[1] / pts.at(-2)[1] - 1, pct)}</span>` : ""}<span class="mut sm">${stamp(a, pts.at(-1)[0])}</span></p>` : ""}
    <section id="hist" class="hist" aria-label="Kursentwicklung"></section>
    ${n > 1 ? `<h3>Deine Käufe und Verkäufe</h3><svg class="chart low" id="ac" tabindex="0" role="img" aria-label="Kursverlauf mit Käufen und Verkäufen"></svg><p class="mut sm"><span class="up">▲</span> Kauf &nbsp; <span class="down">▼</span> Verkauf</p>` : ""}
    ${x ? `<dl class="kpis">${kpi("Wert", eur(x.value), F.n.format(x.shares) + " Stück")}${kpi("Kursgewinn", sgn(x.gain, eur), sgn(x.gainPct, pct), cl(x.gain))}${kpi("Realisiert", sgn(x.realized, eur))}${kpi("Dividenden", eur(x.dividends))}</dl>` : ""}
    <h3>Kurs eintragen</h3><div class="grid"><label>Datum<input id="aDay" type="date" max="${E.iso(E.today())}" value="${E.iso(E.today())}"></label><label>Kurs in €<input id="aPrice" inputmode="decimal" placeholder="leer lassen, wenn unverändert"></label></div>
    <h3>Stammdaten</h3><div class="grid"><label>Name<input id="aName" maxlength="120" value="${esc(a.name)}"></label><label>ISIN<input id="aIsin" value="${esc(a.isin)}"></label><label>Klasse<select id="aCls">${CLASSES.map(c => `<option${c === a.cls ? " selected" : ""}>${c}</option>`).join("")}</select></label>${picks("a", a)}</div>
    <div class="grid"><label>Kursquelle<select id="aSrc"><option value="boerse">Börse (automatisch, über die ISIN)</option><option value="gecko">CoinGecko (Krypto)</option><option value="manual">Von Hand</option><option value="twelve">Twelve Data (eigener Schlüssel)</option></select></label><label id="aSymL">Symbol<input id="aSym" value="${esc(a.symbol)}"></label></div>
    ${buttons("Speichern", `<button type="button" data-act="tx-new" data-v="${esc(id)}">Buchung erfassen</button>`)}`, async () => {
    const g = i => $(i).value.trim(), raw = g("#aPrice"), p = num(raw);
    if (!g("#aName")) return fail("Der Name darf nicht leer sein.");
    if (raw && !(p >= 0)) return fail("Der Kurs ist keine gültige Zahl.");
    if (raw && (!g("#aDay") || E.dn(g("#aDay")) > E.today())) return fail("Bitte ein Kursdatum bis heute angeben.");
    if (["twelve", "gecko"].includes(g("#aSrc")) && !g("#aSym")) return fail("Für diese Kursquelle fehlt das Symbol.");
    const isin = g("#aIsin").toUpperCase(); if (g("#aSrc") === "boerse" && !isin) return fail("Für Börsenkurse fehlt die ISIN.");
    if (isin && isin !== a.isin) {
      if (Object.values(S.assets).some(x => x !== a && x.isin === isin)) return fail("Diese ISIN gehört schon zu einem anderen Wertpapier in deinem Depot.");
      fail("ISIN wird geprüft …"); const w = await checkIsin(isin); if (!dlg.open || !$("#aIsin")) return;
      if (!w.hit) return fail(w.why); delete a.vl;
    }
    a = S.assets[id]; if (!a) return dlg.close(); Object.assign(a, { name: g("#aName"), isin, cls: g("#aCls"), sector: g("#aSec"), region: g("#aReg"), chk: 1, src: g("#aSrc"), symbol: g("#aSym") });
    if (raw) a.p[g("#aDay")] = p;
    dlg.close(); commit(); toast("Gespeichert."); refresh(true);
  });
  $("#aSrc").value = a.src; const sync = () => { const v = $("#aSrc").value; $("#aSymL").hidden = v === "manual" || v === "boerse"; $("#aSym").placeholder = v === "gecko" ? "z. B. bitcoin" : "z. B. AAPL oder SAP:XETR"; }; $("#aSrc").onchange = sync; sync();
  // Neue ISIN: Sektor, Region und Klasse gleich aus dem Verzeichnis übernehmen
  $("#aIsin").oninput = async e => { const v = e.target.value.trim().toUpperCase(); if (!W.isinOk(v)) return; await directory().catch(() => {}); const w = W.isin(v); if (!w || !$("#aIsin")) return; $("#aSec").value = w.sector; $("#aReg").value = w.region; $("#aCls").value = w.cls; };
  history($("#hist"), a);
  if (n > 1) lineChart($("#ac"), { lines: [{ name: "Kurs", data: daily, color: "var(--s1)", area: 1 }], start: first, fmt: v => F.px.format(v), axis: v => F.eur0.format(v), marks });
}

/* ---------- Kursentwicklung: Tag, Woche, Monat, Jahr, gesamt ---------- */
function history(box, a) {
  const here = () => dlg.open && box.isConnected;
  if (S.demo) { box.remove(); return; }
  if (framed) { box.innerHTML = `<h3>Kursentwicklung</h3><p class="mut sm">In dieser Vorschau gesperrt, in der App im Browser sichtbar.</p>`; return; }
  if (a.src === "gecko" && a.symbol) return coinHistory(box, a, here);
  if (!W.isinOk(a.isin)) { box.innerHTML = `<h3>Kursentwicklung</h3><p class="mut sm">Trage unten die ISIN ein, dann erscheint hier das Kursdiagramm.</p>`; return; }
  directory().then(() => {
    if (!here()) return;
    const sym = W.kuerzel(a.isin), none = `<h3>Kursentwicklung</h3><p class="mut sm">Für dieses Wertpapier ist kein Diagramm mit Tag, Woche, Monat und Jahr verfügbar.</p>`;
    if (!sym) { box.innerHTML = none; return; }
    const draw = () => {
      if (!S.settings.tv) {
        box.innerHTML = `<h3>Kursentwicklung</h3><div class="card"><p class="sm">Tag, Woche, Monat, Jahr und gesamter Verlauf kommen als Diagramm von TradingView. Der Anbieter erfährt dabei, welches Wertpapier du ansiehst, aber nicht deine Stückzahlen.</p><div><button type="button" id="hOk">Diagramme laden</button></div></div>`;
        $("#hOk").onclick = () => { S.settings.tv = true; save(); draw(); }; return;
      }
      const dark = matchMedia("(prefers-color-scheme:dark)").matches, cfg = { symbols: [[`${S.settings.tvx}:${sym}|12M`]], chartOnly: false, width: "100%", height: "100%", colorTheme: dark ? "dark" : "light", isTransparent: true, showVolume: false, hideDateRanges: false, hideSymbolLogo: true, scaleMode: "Normal", changeMode: "price-and-percent", chartType: "area", dateRanges: ["1d|1", "1w|15", "1m|60", "12m|1D", "all|1W"] };
      box.innerHTML = `<div class="head"><h3>Kursentwicklung</h3><label class="inline">Börse<select id="hX">${Object.entries(VENUES).map(([k, v]) => `<option value="${k}"${k === S.settings.tvx ? " selected" : ""}>${v}</option>`).join("")}</select></label></div>
        <iframe title="Kursdiagramm ${esc(a.name)} von TradingView" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" src="https://www.tradingview-widget.com/embed-widget/symbol-overview/?locale=de_DE#${esc(encodeURIComponent(JSON.stringify(cfg)))}"></iframe>
        <p class="mut sm">Kurse von TradingView, verzögert. „Alle“ reicht bis zum Beginn der Aufzeichnung an dieser Börse. Fehlt das Wertpapier, wähle eine andere Börse.</p>`;
      $("#hX").onchange = e => { S.settings.tvx = e.target.value; save(); draw(); $("#hX").focus(); };
    };
    draw();
  }).catch(() => { if (here()) box.innerHTML = `<h3>Kursentwicklung</h3><p class="mut sm">Gerade nicht verfügbar, bitte prüfe die Verbindung.</p>`; });
}
// Coinbase führt für diese Coins lange Euro-Reihen; CoinGecko gibt ohne Schlüssel nur ein Jahr heraus
const EURCOINS = { bitcoin: "BTC", ethereum: "ETH", solana: "SOL", ripple: "XRP", cardano: "ADA", litecoin: "LTC", dogecoin: "DOGE", polkadot: "DOT", chainlink: "LINK", "bitcoin-cash": "BCH", stellar: "XLM", "avalanche-2": "AVAX", uniswap: "UNI" };
const coinCache = {};
async function coinbase(id) {
  const day = 864e5, all = [], step = 290 * day; let end = Date.now(), leer = 0;
  // Von heute rückwärts, vier Fenster zugleich, bis vor dem Handelsstart nichts mehr kommt
  while (leer < 2 && end > Date.UTC(2014, 0, 1)) {
    const w = [0, 1, 2, 3].map(i => end - i * step); end -= 4 * step;
    const r = await Promise.all(w.map(e => getJSON(`https://api.exchange.coinbase.com/products/${id}-EUR/candles?granularity=86400&start=${new Date(e - step).toISOString()}&end=${new Date(e).toISOString()}`)));
    for (const x of r) if (x.length) { leer = 0; all.push(...x); } else leer++;
  }
  return [...new Map(all.map(x => [x[0] * 1000, x[4]])).entries()].filter(x => x[1] > 0).sort((a, b) => a[0] - b[0]);
}
function coinHistory(box, a, here) {
  const R = [["1T", "Tag", "seit gestern"], ["1W", "Woche", "in einer Woche"], ["1M", "Monat", "in einem Monat"], ["1J", "Jahr", "in einem Jahr"], ["MAX", "Gesamt", ""]], id = a.symbol;
  let c = coinCache[id]; if (!c || Date.now() - c.at > 5 * 6e4) c = coinCache[id] = { at: Date.now(), d: {}, err: {} };
  let cur = "1J"; const money = v => (Math.abs(v) >= 1 ? F.eur : F.px).format(v), big = v => Math.abs(v) < 10 ? pct(v) : nf({ style: "percent", maximumFractionDigits: 0 }).format(v);
  const paint = () => {
    if (!here()) return;
    box.innerHTML = `<h3>Kursentwicklung</h3><div class="spans" role="group" aria-label="Zeitraum">${R.map(([k, l]) => { const p = c.d[k], g = p && p.at(-1)[1] / p[0][1] - 1; return `<button type="button" data-k="${k}" aria-pressed="${k === cur}">${l}<small class="${p ? clp(g) : ""}">${p ? sgn(g, big) : c.err[k] ? "–" : "…"}</small></button>`; }).join("")}</div>`;
    const p = c.d[cur];
    if (p) {
      const d = p.at(-1)[1] - p[0][1], g = p.at(-1)[1] / p[0][1] - 1, date = new Date(p[0][0]).toLocaleDateString("de-DE");
      box.insertAdjacentHTML("beforeend", `<p><b class="${cl(d)}">${sgn(d, money)} (${sgn(g, big)})</b> <span class="mut sm">${cur === "MAX" ? `seit ${date}, dem Beginn der verfügbaren Kurse` : R.find(r => r[0] === cur)[2]}</span></p><svg class="chart low" id="hc" tabindex="0" role="img" aria-label="Kursverlauf ${R.find(r => r[0] === cur)[1]}: ${sgn(g, pct)}"></svg><p class="mut sm">Quelle: CoinGecko${cur === "MAX" && EURCOINS[id] ? " und Coinbase" : ""}</p>`);
      lineChart($("#hc"), { lines: [{ name: "Kurs", data: p.map(x => x[1]), color: "var(--s1)", area: 1 }], times: p.map(x => x[0]), fmt: money, axis: v => Math.max(...p.map(x => x[1])) < 10 ? F.eur.format(v) : F.eur0.format(v) });
    } else box.insertAdjacentHTML("beforeend", `<p class="mut sm">${c.err[cur] ? "Dieser Zeitraum ist gerade nicht abrufbar. Bitte in einer Minute noch einmal öffnen." : "Verlauf wird geladen …"}</p>`);
    box.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { cur = b.dataset.k; paint(); box.querySelector(`[data-k="${cur}"]`).focus(); });
  };
  const gecko = async (days, ...keys) => {
    try { const p = (await getJSON(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}/market_chart?vs_currency=eur&days=${days}`)).prices.filter(x => x[1] > 0); if (p.length < 2) throw 0;
      for (const [k, d] of keys) c.d[k] = d ? p.filter(x => x[0] >= p.at(-1)[0] - d * 864e5) : p; }
    catch { for (const [k] of keys) c.err[k] = 1; }
    paint();
  };
  paint(); if (c.run) { c.run.then(paint); return; }
  c.run = (async () => {
    await gecko(365, ["1J"]);
    await Promise.all([gecko(30, ["1M"], ["1W", 7]), gecko(1, ["1T"]), (async () => {
      try { const p = EURCOINS[id] ? await coinbase(EURCOINS[id]) : []; if (p.length > 370) c.d.MAX = p; else if (c.d["1J"]) c.d.MAX = c.d["1J"]; else c.err.MAX = 1; } catch { c.err.MAX = 1; }
      paint();
    })()]);
    if (Object.keys(c.err).length) delete coinCache[id];
  })();
}

/* ---------- Import (CSV und PDF) ---------- */
let pdfLib;
const loadPdf = () => pdfLib ||= import("./vendor/pdf.min.js").then(m => { m.GlobalWorkerOptions.workerSrc = new URL("vendor/pdf.worker.min.js", location.href).href; return m; }).catch(e => { pdfLib = null; throw e; });
async function pdfText(file) {
  const lib = await loadPdf(), task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, stopAtErrors: false });
  try {
    const doc = await task.promise, out = [];
    for (let i = 1; i <= Math.min(doc.numPages, 20); i++) { const c = await (await doc.getPage(i)).getTextContent(); out.push(Broker.toLines(c.items.filter(t => t.str !== undefined).map(t => ({ str: t.str, x: t.transform[4], y: t.transform[5], w: t.width })))); }
    return out.join("\n");
  } finally { task.destroy(); }
}
const decode = buf => { try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); } };
function importDialog(files) {
  let items = [], failed = [], notes = [], working = false; // items: { q, src, hints, on, near }
  open("Importieren", `<p class="mut sm">CSV-Export oder PDF-Abrechnungen deines Brokers, auch mehrere auf einmal. Die Dateien werden in diesem Browser gelesen und nirgends hochgeladen.</p>
    <label id="iDrop" class="drop"><span><b>Dateien auswählen</b> oder hierher ziehen</span><input id="iFile" type="file" multiple accept=".csv,.txt,.pdf,text/csv,application/pdf"></label>
    <details><summary class="sm">CSV-Text einfügen</summary><label>Inhalt<textarea id="iText" rows="4"></textarea></label></details>
    ${S.portfolios.length > 1 ? `<label>In Depot<select id="iPf">${S.portfolios.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>` : ""}
    <div id="iOut" aria-live="polite"></div>${buttons("Importieren")}`, () => {
    if (working) return fail("Die Dateien werden noch gelesen.");
    const pick = items.filter(x => x.on); if (!pick.length) return fail(items.length ? "Es ist keine Buchung ausgewählt." : "Bitte zuerst eine Datei wählen.");
    const assets = {}, fresh = [];
    for (const { q } of pick) {
      const why = !q.date || E.dn(q.date) > E.today() ? "Datum prüfen" : !q.name.trim() ? "Name fehlt" : q.type === "dividend" ? !(q.amount > 0) && "Bruttobetrag prüfen" : !(q.shares > 0) ? "Stückzahl prüfen" : !(q.price >= 0) && "Kurs prüfen";
      if (why || ![q.fee, q.tax].every(Number.isFinite)) return fail(`${q.name || q.isin || "Buchung"}: ${why || "Gebühr oder Steuer prüfen"}.`);
      const w = q.isin ? W.isin(q.isin) : null, a = findAsset(q, assets) || (x => assets[x.id] = x)(w ? newAsset(w) : { ...newAsset({ name: q.name.trim(), isin: q.isin, cls: q.cls }), src: W.isinOk(q.isin) ? "boerse" : "manual" });
      const d = q.type === "dividend"; fresh.push({ id: uid(), pf: pf(), asset: a.id, type: q.type, date: q.date, shares: d ? 0 : q.shares, price: d ? 0 : q.price, amount: d ? q.amount : 0, fee: q.fee, tax: q.tax });
    }
    const next = S.tx.concat(fresh), over = oversold(next).length - oversold(S.tx).length;
    dlg.close();
    undoable(`${fresh.length} ${fresh.length === 1 ? "Buchung" : "Buchungen"} importiert.${over > 0 ? ` Achtung: ${over} Verkäufe übersteigen den Bestand, vermutlich fehlen Käufe.` : ""}`, () => { Object.assign(S.assets, assets); S.tx = next; });
    refresh(true);
  });
  const pf = () => $("#iPf")?.value || S.portfolios[0].id;
  const findAsset = (q, extra = {}) => [...Object.values(S.assets), ...Object.values(extra)].find(a => q.isin && a.isin ? a.isin === q.isin : a.name === q.name);
  // Schon vorhanden: gleiches Wertpapier, gleicher Tag und Typ, gleiche Stückzahl bzw. gleicher Betrag
  function mark() {
    const pool = S.tx.filter(t => t.pf === pf()).map(t => ({ ...t }));
    for (const x of items) { const a = findAsset(x.q), k = a ? pool.findIndex(t => t.asset === a.id && t.type === x.q.type && t.date === x.q.date && (t.type === "dividend" ? Math.abs(t.amount - x.q.amount) < .02 : Math.abs(t.shares - x.q.shares) < 1e-6)) : -1;
      x.near = k >= 0; if (x.near) pool.splice(k, 1);
      if (!x.touched) x.on = !x.near && !x.hints.length; }
  }
  const NAMES = { type: "Art", date: "Datum", name: "Name", isin: "ISIN", shares: "Stück", price: "Kurs in €", amount: "Bruttobetrag in €", fee: "Gebühr in €", tax: "Steuer in €" };
  const total = q => q.type === "dividend" ? q.amount - q.fee - q.tax : q.type === "buy" ? q.shares * q.price + q.fee + q.tax : q.shares * q.price - q.fee - q.tax;
  const head = x => `${esc(TYPE[x.q.type])} <b>${esc(x.q.name || "Ohne Namen")}</b><span class="mut sm">${x.q.date ? day(x.q.date) : "ohne Datum"}${x.q.type === "dividend" ? "" : `, ${F.n.format(x.q.shares || 0)} Stück zu ${F.px.format(x.q.price || 0)}`}, ${x.q.type === "buy" ? "gezahlt" : "erhalten"} ${eur(total(x.q) || 0)}</span>`;
  function show() {
    const flagged = items.filter(x => x.hints.length && !x.near).length, dup = items.filter(x => x.near).length, max = 200;
    $("#iOut").innerHTML = (working ? `<p>Dateien werden gelesen …</p>` : "") + (items.length ? `<p><b>${items.length} ${items.length === 1 ? "Buchung" : "Buchungen"} erkannt</b>${flagged ? `, ${flagged} bitte prüfen` : ""}${dup ? `, ${dup} vermutlich schon vorhanden` : ""}. Übernommen wird, was angehakt ist.</p>
      <ul class="imp">${items.slice(0, max).map((x, i) => `<li><input type="checkbox" id="ic${i}" data-i="${i}"${x.on ? " checked" : ""} aria-label="${esc(x.q.name)} übernehmen"><details data-i="${i}"${x.open ? " open" : ""}><summary><span id="ih${i}">${head(x)}</span>${x.near ? `<em>Vermutlich schon vorhanden</em>` : ""}${x.hints.length ? `<em class="down">Bitte prüfen: ${esc(x.hints.join(", "))}</em>` : ""}</summary><div class="grid"></div><p class="mut sm">${esc(x.src)}</p></details></li>`).join("")}</ul>${items.length > max ? `<p class="mut sm">Die ersten ${max} werden angezeigt. Die übrigen angehakten Buchungen werden ebenfalls übernommen.</p>` : ""}` : "")
      + (failed.length ? `<p class="down"><b>Nicht gelesen</b></p><ul class="sm">${failed.slice(0, 30).map(f => `<li>${esc(f)}</li>`).join("")}</ul>` : "") + notes.map(n => `<p class="mut sm">${esc(n)}</p>`).join("");
    dlg.querySelectorAll("#iOut details[open]").forEach(fields);
  }
  // Felder erst beim Aufklappen anlegen, damit große Importe schnell bleiben
  function fields(d) {
    const i = +d.dataset.i, q = items[i].q, box = d.querySelector(".grid"), dv = q.type === "dividend";
    box.innerHTML = ["type", "date", "name", "isin", ...(dv ? ["amount"] : ["shares", "price"]), "fee", "tax"].map(k => `<label>${NAMES[k]}${k === "type" ? `<select data-k="type">${Object.entries(TYPE).map(([v, l]) => `<option value="${v}"${v === q.type ? " selected" : ""}>${l}</option>`).join("")}</select>` : `<input data-k="${k}" ${k === "date" ? 'type="date"' : ["name", "isin"].includes(k) ? "" : 'inputmode="decimal"'} value="${esc(typeof q[k] === "number" ? inp(q[k]) : q[k])}">`}</label>`).join("");
  }
  const out = $("#iOut");
  out.addEventListener("toggle", e => { if (e.target.matches("details")) { const x = items[+e.target.dataset.i]; x.open = e.target.open; if (x.open && !e.target.querySelector("label")) fields(e.target); } }, true);
  out.addEventListener("input", e => {
    const i = +(e.target.dataset.i ?? e.target.closest("details")?.dataset.i), x = items[i], k = e.target.dataset.k; if (!x) return; fail("");
    x.touched = true;
    if (!k) { x.on = e.target.checked; return; }
    x.q[k] = ["type", "date", "name"].includes(k) ? e.target.value : k === "isin" ? e.target.value.trim().toUpperCase() : num(e.target.value);
    if (k === "isin" || k === "name") { x.hints = x.hints.filter(h => !/ISIN/.test(h)).concat(k === "isin" ? checkRow(x.q) : []); }
    if (k === "type") fields(e.target.closest("details"));
    $("#ih" + i).innerHTML = head(x);
  });
  // Ohne gültige ISIN ist nicht sicher, welches Wertpapier gemeint ist. Eindeutige Namen werden ergänzt.
  function checkRow(q) {
    if (q.isin) return W.isinOk(q.isin) ? [] : ["ISIN ungültig"];
    if (q.cls === "Krypto" || findAsset(q)) return [];
    const w = W.name(q.name); if (w) { q.isin = w.isin; return []; }
    return ["Wertpapier ohne ISIN, bitte ergänzen"];
  }
  function addCSV(text, src) {
    const r = E.readTransactions(text);
    if (r.error) { failed.push(`${src}: ${r.error}`); return; }
    for (const q of r.rows) items.push({ q, src, hints: checkRow(q) });
    if (r.skipped.length) { const by = {}; r.skipped.forEach(s => (by[s.why] ||= []).push(s.line)); notes.push(`${src}: ${r.skipped.length} Zeilen übersprungen. ` + Object.entries(by).slice(0, 8).map(([w, l]) => `${w} (Zeile ${l.slice(0, 4).join(", ")}${l.length > 4 ? " …" : ""})`).join("; ")); }
  }
  async function read(list) {
    if (working || !list.length) return; working = true; fail(""); show(); await directory().catch(() => {});
    for (const f of list) {
      if (!$("#iOut")) return;
      try {
        const buf = await f.slice(0, 5).arrayBuffer(), isPdf = decode(buf).startsWith("%PDF");
        if (isPdf) { const d = Broker.parseDoc(await pdfText(f)); if (d.error) failed.push(`${f.name}: ${d.error}`); else { const { type, date, isin, name, shares, price, amount, fee, tax, cls, hints } = d; const q = { type, date, isin, name, shares, price, amount, fee, tax, cls }; items.push({ q, src: f.name, hints: hints.concat(checkRow(q)) }); } }
        else addCSV(decode(await f.arrayBuffer()), f.name);
      } catch (e) { failed.push(`${f.name}: ${e?.name === "PasswordException" ? "Das PDF ist passwortgeschützt." : "Die Datei ließ sich nicht lesen."}`); }
    }
    working = false; if ($("#iOut") !== out) return; mark(); show();
  }
  $("#iFile").onchange = async e => { const l = [...e.target.files]; e.target.value = ""; await read(l); };
  const drop = $("#iDrop"); drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); }; drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); read([...e.dataTransfer.files]); };
  $("#iText").oninput = e => { items = items.filter(x => x.src !== "Eingefügter Text"); failed = failed.filter(x => !x.startsWith("Eingefügter Text")); notes = notes.filter(x => !x.startsWith("Eingefügter Text")); if (e.target.value.trim()) addCSV(e.target.value, "Eingefügter Text"); mark(); show(); };
  directory().catch(() => {});
  if ($("#iPf")) { if (S.active !== "all") $("#iPf").value = S.active; $("#iPf").onchange = () => { mark(); show(); }; }
}
const toCSV = () => { const q = s => `"${String(s).replace(/"/g, '""')}"`, n = v => String(v || 0).replace(".", ","); return ["Datum;Typ;ISIN;Name;Klasse;Stück;Kurs;Betrag;Gebühr;Steuer;Währung", ...E.sortTx(C.tx).map(t => { const a = S.assets[t.asset]; return [t.date, TYPE[t.type], q(a.isin), q(a.name), a.cls, n(t.shares), n(t.price), n(t.type === "dividend" ? t.amount : +(t.shares * t.price).toFixed(2)), n(t.fee), n(t.tax), "EUR"].join(";"); })].join("\n"); };
function give(title, name, text, type) {
  if (!framed) { const a = document.createElement("a"), u = URL.createObjectURL(new Blob([text], { type })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); return; }
  open(title, `<p class="mut sm">In dieser Vorschau sind Downloads gesperrt. Kopiere den Inhalt in eine Datei namens ${esc(name)}.</p><textarea id="gText" rows="8" readonly></textarea><div class="acts"><button type="button" data-act="close">Schließen</button><button type="button" class="primary" data-act="copy">Kopieren</button></div>`); $("#gText").value = text;
}
const ask = (title, msg, ok, fn) => open(title, `<p>${esc(msg)}</p>${buttons(ok)}`, () => { dlg.close(); fn(); });

/* ---------- Weitere Kursquellen ---------- */
const getJSON = async (u, o) => { const r = await fetch(u, { ...o, signal: AbortSignal.timeout(20000) }); const j = await r.json().catch(() => null); if (!r.ok || !j || j.status === "error") throw Error(r.status === 429 || j?.code === 429 ? "Abruflimit erreicht, später erneut versuchen" : j?.code === 401 || r.status === 401 ? "Schlüssel ungültig" : j?.message || `Fehler ${r.status}`); return j; };
async function twelve(symbol, from) { const j = await getJSON(`https://api.twelvedata.com/time_series?${new URLSearchParams({ symbol, interval: "1day", outputsize: 5000, start_date: from, apikey: S.settings.key })}`); const m = {}; for (const v of j.values || []) if (+v.close > 0) m[v.datetime.slice(0, 10)] = +v.close; if (!Object.keys(m).length) throw Error("keine Kurse gefunden"); return { m, cur: j.meta?.currency || "" }; }
let busy = false;
async function fetchPrices(quiet) {
  const list = Object.values(S.assets).filter(a => ["twelve", "gecko"].includes(a.src) && a.symbol);
  if (busy || framed || !list.length) return; busy = true; if (!quiet) toast("Kurse werden abgerufen …");
  const errs = [], fx = {}; let ok = 0;
  for (const a of list) try {
    const from = S.tx.filter(t => t.asset === a.id).map(t => t.date).sort()[0] || E.iso(E.today() - 365); let got = {};
    if (a.src === "gecko") { const j = await getJSON(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(a.symbol)}/market_chart?vs_currency=eur&days=365`); for (const [ms, v] of j.prices || []) if (v > 0) got[new Date(ms).toISOString().slice(0, 10)] = v; if (!Object.keys(got).length) throw Error("keine Kurse gefunden"); }
    else {
      if (!S.settings.key) throw Error("Twelve-Data-Schlüssel fehlt");
      const { m, cur } = await twelve(a.symbol, from), pence = /^GB(p|X)$/.test(cur), c = pence ? "GBP" : cur;
      if (!c) throw Error("Währung unbekannt");
      if (c === "EUR") got = m;
      else { // 1 EUR = x Fremdwährung; letzter bekannter Wechselkurs vor oder am Kurstag
        const E_ = await (fx[c] ||= twelve(`EUR/${c}`, E.iso(E.dn(from) - 10))), days = Object.keys(E_.m).sort(); let k = 0;
        for (const d of Object.keys(m).sort()) { while (k + 1 < days.length && days[k + 1] <= d) k++; got[d] = +(m[d] / (pence ? 100 : 1) / E_.m[days[k]]).toFixed(6); }
      }
    }
    // Das Wertpapier kann während des Abrufs geändert worden sein
    if (S.assets[a.id]) { Object.assign(S.assets[a.id].p, got); ok++; }
  } catch (e) { errs.push(`${a.name}: ${e.name === "TimeoutError" ? "Zeitüberschreitung" : e instanceof TypeError ? "Anbieter nicht erreichbar" : e.message}`); }
  busy = false; if (ok) S.fetched = Date.now();
  save(); compute(); if (!dlg.open) render();
  if (!quiet || errs.length) toast(errs.length ? `${ok} von ${list.length} aktualisiert. ${errs.slice(0, 3).join("; ")}` : `${ok} ${ok === 1 ? "Position" : "Positionen"} aktualisiert.`);
}

/* ---------- Ereignisse ---------- */
const wipe = () => { S = blank(); ui.range = "1J"; };
const ACT = {
  range: v => { ui.range = v; render(); }, mode: v => { ui.mode = v; render(); }, by: v => { ui.by = v; render(); }, year: v => { ui.year = +v; render(); }, type: v => { ui.type = v; render(); },
  sort: v => { if (ui.sort === v) ui.dir *= -1; else { ui.sort = v; ui.dir = v === "name" ? 1 : -1; } render(); }, more: () => { ui.more = 1; ledgerRows(); },
  "tx-new": v => S.demo ? ask("Eigenes Depot starten", "Du siehst gerade das Beispieldepot. Für eigene Buchungen wird es entfernt.", "Eigenes Depot starten", () => { wipe(); commit(); txDialog(); }) : txDialog(null, v),
  "tx-edit": v => txDialog(S.tx.find(t => t.id === v)), "tx-del": v => { const next = S.tx.filter(t => t.id !== v); if (oversold(next).length > oversold(S.tx).length) return fail("Ohne diesen Kauf wäre ein späterer Verkauf nicht gedeckt. Lösche zuerst den Verkauf."); dlg.close(); undoable("Buchung gelöscht.", () => { S.tx = next; }); },
  asset: v => assetDialog(v), close: () => dlg.close(), fetch: async () => { await refresh(true); toast(feedErr ? `Börsenkurse: ${feedErr}` : "Kurse aktualisiert."); fetchPrices(true); render(); },
  csv: () => S.demo ? ask("Eigenes Depot starten", "Für den Import wird das Beispieldepot entfernt.", "Eigenes Depot starten", () => { wipe(); commit(); importDialog(); }) : importDialog(),
  "csv-out": () => give("Buchungen als CSV", "depotbuch-buchungen.csv", "\uFEFF" + toCSV(), "text/csv"),
  backup: () => give("Sicherung", `depotbuch-${E.iso(E.today())}.json`, JSON.stringify({ ...S, settings: { ...S.settings, key: "" } }), "application/json"),
  copy: async () => { const t = $("#gText"); try { await navigator.clipboard.writeText(t.value); toast("Kopiert."); } catch { t.select(); toast("Bitte mit Strg+C kopieren."); } },
  restore: () => open("Sicherung einspielen", `<p class="mut sm">Ersetzt alle aktuellen Daten.</p><label>Datei<input id="rFile" type="file" accept=".json,application/json"></label><label>oder Inhalt einfügen<textarea id="rText" rows="5"></textarea></label>${buttons("Einspielen")}`, async () => {
    const f = $("#rFile").files[0]; let d; try { d = clean(JSON.parse(f ? await f.text() : $("#rText").value)); } catch (e) { return fail(e instanceof SyntaxError ? "Die Datei ist keine gültige Sicherung." : e.message); }
    d.settings.key ||= S.settings.key; dlg.close(); undoable("Sicherung eingespielt.", () => { S = d; }); }),
  start: () => { wipe(); location.hash = "uebersicht"; commit(); },
  wipe: () => ask("Alle Daten löschen", "Alle Depots, Buchungen und Kurse werden aus diesem Browser entfernt.", "Löschen", () => undoable("Alle Daten gelöscht.", wipe)),
  "pf-edit": v => { const p = S.portfolios.find(x => x.id === v); open(p ? "Depot bearbeiten" : "Depot anlegen", `<label>Name<input id="pName" maxlength="60" value="${esc(p?.name)}"></label>${buttons("Speichern", p && S.portfolios.length > 1 ? `<button type="button" class="danger" data-act="pf-del" data-v="${esc(v)}">Depot löschen</button>` : "")}`, () => { const name = $("#pName").value.trim(); if (!name) return fail("Bitte einen Namen angeben."); if (p) p.name = name; else S.portfolios.push({ id: uid(), name }); dlg.close(); commit(); }); },
  "pf-del": v => { dlg.close(); undoable("Depot mit allen Buchungen gelöscht.", () => { S.portfolios = S.portfolios.filter(p => p.id !== v); S.tx = S.tx.filter(t => t.pf !== v); if (S.active === v) S.active = "all"; }); }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (!b) return; const { act, v } = b.dataset; ACT[act](v);
  if (!dlg.open && !b.isConnected) [...document.querySelectorAll(`[data-act="${act}"]`)].find(x => x.dataset.v === v)?.focus({ preventScroll: true }); });
dlg.addEventListener("submit", e => { e.preventDefault(); submit?.(); });
dlg.addEventListener("close", () => { hideTip(); if (!dlg.open) { dlg.innerHTML = ""; if (dirty) { dirty = false; render(); } } });
$("#pf").onchange = e => { S.active = e.target.value; if (!S.demo) save(); compute(); render(); };
$("#view").addEventListener("input", e => { if (e.target.id === "q") { ui.q = e.target.value; ledgerRows(); } });
$("#view").addEventListener("change", e => { if (e.target.id === "tv") { S.settings.tv = e.target.checked; save(); } if (e.target.id === "method") { S.settings.method = e.target.value; commit(); } if (e.target.id === "key") { S.settings.key = e.target.value.trim(); save(); } });
addEventListener("hashchange", () => { render(); scrollTo(0, 0); });

compute(); render();
if (!framed) {
  if ("serviceWorker" in navigator && /^http/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (!S.demo) refresh(); enrich();
  if (Date.now() - (S.fetched || 0) > 6 * 36e5) fetchPrices(true);
  setInterval(() => { if (!document.hidden && !S.demo) refresh(); }, 6e4);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !S.demo) refresh(); });
}
}
