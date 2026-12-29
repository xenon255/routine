/* Wertpapierverzeichnis: Suche, Prüfung und Auswahllisten. Reine Funktionen ohne DOM. */
(function (root) {
  "use strict";
  const SEKTOREN = ["Technologie", "Finanzen", "Gesundheit", "Industrie", "Zyklischer Konsum", "Basiskonsum", "Kommunikation", "Energie", "Versorger", "Grundstoffe", "Immobilien", "Gemischt", "Anleihen", "Rohstoffe", "Geldmarkt", "Krypto"];
  const REGIONEN = ["Welt", "Europa", "Eurozone", "Nordamerika", "Lateinamerika", "Asien-Pazifik", "Schwellenländer", "Afrika und Nahost"];
  // Ländercodes für die Online-Prüfung; die Namen sind zugleich die Auswahlliste
  const LAENDER = { DE: "Deutschland", US: "USA", AR: "Argentinien", AU: "Australien", BE: "Belgien", BR: "Brasilien", CL: "Chile", CN: "China", DK: "Dänemark", FI: "Finnland", FR: "Frankreich", GR: "Griechenland", GB: "Großbritannien", HK: "Hongkong", IN: "Indien", ID: "Indonesien", IE: "Irland", IL: "Israel", IT: "Italien", JP: "Japan", CA: "Kanada", LU: "Luxemburg", MX: "Mexiko", NZ: "Neuseeland", NL: "Niederlande", NO: "Norwegen", AT: "Österreich", PL: "Polen", PT: "Portugal", SE: "Schweden", CH: "Schweiz", SG: "Singapur", ES: "Spanien", ZA: "Südafrika", KR: "Südkorea", TW: "Taiwan", TH: "Thailand", CZ: "Tschechien", TR: "Türkei", HU: "Ungarn" };
  const ALIAS = { google: "alphabet", facebook: "meta platforms", telekom: "deutsche telekom", vw: "volkswagen", bmw: "bayerische motoren", "münchener rück": "munchener ruckversicherungs" };
  const norm = s => String(s).toLowerCase().replace(/aktiengesellschaft/g, "ag").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9&]+/g, " ").trim();

  function isinOk(s) {
    if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s)) return false;
    const z = [...s].map(c => parseInt(c, 36)).join(""); let sum = 0;
    [...z].reverse().forEach((d, i) => { const n = +d * (i % 2 ? 2 : 1); sum += n > 9 ? n - 9 : n; });
    return sum % 10 === 0;
  }
  let liste = [], nach = new Map(), namen = new Map();
  function laden(roh) {
    liste = roh.zeilen.split("\n").map(z => { const [isin, name, sym, k, s, r, rang] = z.split("\t"); return { isin, name, sym, cls: roh.klassen[k], sector: roh.sektoren[s], region: roh.regionen[r], rang: +rang, n: norm(name) }; });
    nach = new Map(liste.map(x => [x.isin, x])); namen = new Map();
    for (const x of liste) namen.set(x.n, namen.has(x.n) ? null : x); // mehrdeutige Namen nie automatisch zuordnen
  }
  const isin = i => nach.get(i) || null, name = n => namen.get(norm(n)) || null;

  // Erstes Kürzel ist das deutsche; „-“ steht für „keines bekannt“
  const kuerzel = i => { const s = (nach.get(i)?.sym || "").split(" ")[0]; return s === "-" ? "" : s; }, zeigen = s => String(s || "").replace(/^- ?/, "");

  // Treffer nach Güte: ISIN, Kürzel, Namensanfang, Wortanfang, Wortteil. `kurse` hebt gehandelte Papiere nach oben.
  function suche(q, kurse = {}, max = 8) {
    const roh = q.trim().toUpperCase().replace(/\s/g, ""), n = norm(q); if (n.length < 2) return [];
    const suchen = [n, ALIAS[q.trim().toLowerCase()] && norm(ALIAS[q.trim().toLowerCase()])].filter(Boolean), out = [];
    for (const x of liste) {
      let g = 0;
      if (x.isin === roh) g = 100; else if (roh.length >= 4 && x.isin.startsWith(roh)) g = 60;
      else if (x.sym && x.sym.split(" ").includes(roh)) g = 80;
      for (const s of suchen) {
        if (x.n === s) g = Math.max(g, 90); else if (x.n.startsWith(s + " ")) g = Math.max(g, 75); else if (x.n.startsWith(s)) g = Math.max(g, 55);
        else { const w = " " + x.n; if (s.split(" ").every(t => w.includes(" " + t))) g = Math.max(g, 45); else if (s.length > 3 && s.split(" ").every(t => x.n.includes(t))) g = Math.max(g, 20); }
      }
      if (g) out.push([g + (kurse[x.isin] ? 6 : 0) + x.rang * 2 - Math.min(x.name.length, 80) / 40, x]);
    }
    return out.sort((a, b) => b[0] - a[0]).slice(0, max).map(x => x[1]);
  }
  // Antwort der offenen Kennungssuche von Eulerpool in einen Eintrag übersetzen; null = Wertpapier gibt es dort nicht
  function ausKennung(j, i) {
    const x = Array.isArray(j) && j.find(y => y?.found && y.security?.isin === i); if (!x) return null;
    const t = String(x.security.type || ""), nm = String(x.security.name || x.company?.name || "").trim(); if (!nm) return null;
    const cls = /etf|etc/i.test(t) ? "ETF" : /fund/i.test(t) ? "Fonds" : /bond|note/i.test(t) ? "Anleihe" : "Aktie";
    return { isin: i, name: nm.slice(0, 120), sym: String(x.listing?.ticker || ""), cls, sector: cls === "Anleihe" ? "Anleihen" : "", region: cls === "Aktie" ? LAENDER[x.company?.country || x.security.country] || "" : "" };
  }
  root.Papiere = { SEKTOREN, REGIONEN, LAENDER, isinOk, laden, suche, isin, name, kuerzel, zeigen, ausKennung };
  if (typeof module !== "undefined") module.exports = root.Papiere;
})(typeof window !== "undefined" ? window : globalThis);
