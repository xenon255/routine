// Holt die 15 Minuten verzögerten Handelsdaten, die Xetra, Tradegate und Börse Frankfurt
// nach MiFID II kostenlos veröffentlichen, und schreibt daraus zwei Dateien:
//   kurse.json    letzter Kurs je ISIN in Euro
//   verlauf.json  Schlusskurse der letzten 40 Handelstage
// Aufruf: node holen.mjs <Ordner>. Im Ordner liegen, falls vorhanden, die Dateien vom letzten Lauf.
import { gunzipSync } from "node:zlib";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const BASIS = "https://mfs.deutsche-boerse.com/api/", TAGE = 40, BLOCK = 8, BUDGET = 12 * 6e4, MAX = 200;
// Quelle mit ihren Handelszeiten in UTC (Sommer- und Winterzeit abgedeckt)
const QUELLEN = { DETR: ["06:55", "17:05"], DGAT: ["05:25", "21:05"], DFRA: ["05:55", "21:05"] };
export const leer = () => ({ kurse: { v: 1, stand: "", tag: "", quellen: {}, k: {} }, verlauf: { v: 1, tage: [], k: {} } });

// Eine Minutendatei (JSON je Zeile) zu [isin, preis, zeit in ms]; nur Euro-Stückpreise echter Umsätze
export function lesen(text) {
  const out = [];
  for (const z of text.split("\n")) {
    if (!z.trim()) continue;
    let t; try { t = JSON.parse(z); } catch { continue; }
    const p = +t.price, ms = Date.parse(t.tradingDateAndTime);
    if (t.priceCurrency !== "EUR" || t.priceNotation !== "MONE" || !(+t.quantity > 0) || !(p > 0) || !ms || !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(t.instrumentIdentificationCode)) continue;
    out.push([t.instrumentIdentificationCode, p, ms]);
  }
  return out;
}
// Umsätze einer Minute einarbeiten; Minuten müssen zeitlich aufsteigend kommen
export function einarbeiten(s, tag, trades) {
  const { kurse, verlauf } = s;
  if (kurse.tag && tag > kurse.tag) abschliessen(s);
  if (!kurse.tag || tag > kurse.tag) kurse.tag = tag;
  for (const [isin, p, ms] of trades) {
    const min = Math.floor(ms / 6e4), alt = kurse.k[isin];
    if (new Date(ms).toISOString().slice(0, 10) !== tag) continue; // Nachmeldungen früherer Tage
    if (!alt || ms >= (alt.ms ?? alt[1] * 6e4)) { const n = [p, min]; Object.defineProperty(n, "ms", { value: ms }); kurse.k[isin] = n; }
  }
  return verlauf;
}
function abschliessen({ kurse, verlauf }) {
  const tag = kurse.tag, d = Date.parse(tag) / 6e4, heute = Object.entries(kurse.k).filter(([, x]) => x[1] >= d && x[1] < d + 1440);
  if (!heute.length || verlauf.tage.at(-1) >= tag) return;
  const n = verlauf.tage.push(tag);
  for (const [isin, x] of heute) { const r = verlauf.k[isin] ||= []; while (r.length < n - 1) r.push(0); r.push(x[0]); }
  const weg = Math.max(0, n - TAGE);
  if (weg) { verlauf.tage.splice(0, weg); for (const i in verlauf.k) { verlauf.k[i].splice(0, weg); if (!verlauf.k[i].some(Boolean)) delete verlauf.k[i]; } }
  for (const i in kurse.k) if (kurse.k[i][1] < d - 60 * 1440) delete kurse.k[i]; // seit zwei Monaten kein Umsatz
}

// Die Börse lässt von GitHub aus nur rund 30 Dateien je Minute zu. Bei großem Rückstand bleiben
// die jüngsten Minuten und die Schlussauktion vollständig, dazwischen wird gleichmäßig ausgedünnt.
export function ausduennen(auftrag, max = MAX) {
  if (auftrag.length <= max) return auftrag;
  const ende = {}; for (const a of auftrag) if (!(ende[a.q] > a.zeit)) ende[a.q] = a.zeit;
  const minuten = z => Date.parse(z + "Z") / 6e4, wichtig = a => minuten(ende[a.q]) - minuten(a.zeit) < 15 || a.q === "DETR" && /T1[56]:3[5-7]$/.test(a.zeit);
  const muss = new Set(auftrag.filter(wichtig)), rest = auftrag.filter(a => !muss.has(a)), platz = Math.max(0, max - muss.size), schritt = rest.length / Math.max(1, platz);
  for (let i = 0; i < platz && i * schritt < rest.length; i++) muss.add(rest[Math.floor(i * schritt)]);
  return auftrag.filter(a => muss.has(a));
}

const warte = ms => new Promise(r => setTimeout(r, ms));
let pause = 0; // bis dahin ruhen alle Abrufe, wenn der Server bremst
async function hole(url) {
  for (let v = 0; ; v++) try {
    while (Date.now() < pause) await warte(pause - Date.now() + Math.random() * 500);
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (r.status === 404) return null;
    if (r.status === 429) pause = Math.max(pause, Date.now() + Math.min(120, +r.headers.get("retry-after") || 20) * 1000);
    if (!r.ok) throw Error(`HTTP ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  } catch (e) { if (v >= 4) throw Error(`${url.split("?")[0]}: ${e.message}`); await warte(1500 * 2 ** v + Math.random() * 1000); }
}
async function main(ordner) {
  mkdirSync(ordner, { recursive: true });
  const s = leer(), lade = n => { try { const j = JSON.parse(readFileSync(join(ordner, n + ".json"), "utf8")); if (j.v === 1) s[n] = j; } catch (e) { if (e.code !== "ENOENT") console.warn(`${n}.json unlesbar, beginne neu`); } };
  lade("kurse"); lade("verlauf");
  let auftrag = []; const fehler = [];
  const beginn = Date.now(), start = new Date(beginn - 864e5).toISOString().slice(0, 16);
  for (const [q, [von, bis]] of Object.entries(QUELLEN)) try {
    const liste = JSON.parse(await hole(`${BASIS}${q}-posttrade`)).CurrentFiles, ab = s.kurse.quellen[q] || start;
    for (const f of liste) { const m = f.match(/-(\d{4}-\d\d-\d\d)T(\d\d)_(\d\d)\.json\.gz$/); if (!m) continue; const uhr = `${m[2]}:${m[3]}`, zeit = `${m[1]}T${uhr}`; if (zeit > ab && uhr >= von && uhr <= bis) auftrag.push({ q, f, tag: m[1], zeit }); }
  } catch (e) { fehler.push(`${q}: ${e.message}`); }
  if (fehler.length === Object.keys(QUELLEN).length) throw Error(fehler.join("; "));
  auftrag.sort((a, b) => a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0);
  const alle = auftrag.length; auftrag = ausduennen(auftrag); if (auftrag.length < alle) console.log(`Rückstand: ${auftrag.length} von ${alle} Dateien ausgewählt`);
  const stopp = new Set(); let n = 0;
  for (let i = 0; i < auftrag.length; i += BLOCK) {
    if (Date.now() - beginn > BUDGET) { console.log(`Zeitbudget erreicht, ${auftrag.length - i} Dateien folgen im nächsten Lauf`); break; }
    if (i && i % (BLOCK * 60) === 0) console.log(`${i} von ${auftrag.length} Dateien`);
    const block = auftrag.slice(i, i + BLOCK).filter(a => !stopp.has(a.q)); if (!block.length) continue;
    const daten = await Promise.all(block.map(async a => { try { const b = await hole(`${BASIS}download/${a.f}`); return b ? lesen(gunzipSync(b).toString("utf8")) : []; } catch (e) { return e; } }));
    block.forEach((a, k) => {
      if (stopp.has(a.q)) return;
      // Bei einem Fehler bleibt der Merker stehen, der nächste Lauf holt den Rest dieser Quelle nach
      if (daten[k] instanceof Error) { stopp.add(a.q); fehler.push(daten[k].message); return; }
      einarbeiten(s, a.tag, daten[k]); s.kurse.quellen[a.q] = a.zeit; n += daten[k].length;
    });
  }
  s.kurse.vt = s.verlauf.tage.at(-1) || "";
  s.kurse.stand = Object.values(s.kurse.quellen).sort().at(-1) || "";
  writeFileSync(join(ordner, "kurse.json"), JSON.stringify(s.kurse));
  writeFileSync(join(ordner, "verlauf.json"), JSON.stringify(s.verlauf));
  console.log(`${auftrag.length} Dateien, ${n} Umsätze, ${Object.keys(s.kurse.k).length} Wertpapiere, Stand ${s.kurse.stand}, Verlauf ${s.verlauf.tage.length} Tage`);
  if (fehler.length) { console.warn("Teilweise fehlgeschlagen:\n" + fehler.join("\n")); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2] || "aus").catch(e => { console.error(e.message); process.exit(1); });
