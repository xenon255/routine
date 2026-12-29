const { test } = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs");
const P = require("./papiere.js"), w = {};
new Function("window", fs.readFileSync(__dirname + "/wertpapiere.js", "utf8"))(w); P.laden(w.WERTPAPIERE);

test("Suche findet über Name, Kürzel, ISIN und Umgangssprache", () => {
  for (const [q, isin] of [["apple", "US0378331005"], ["AAPL", "US0378331005"], ["DE0007164600", "DE0007164600"], ["google", "US02079K3059"], ["Siemens", "DE0007236101"], ["telekom", "DE0005557508"], ["nestlé", "CH0038863350"]]) assert.equal(P.suche(q)[0]?.isin, isin, q);
  assert.deepEqual(P.suche("gibtesnicht xyz"), []); assert.deepEqual(P.suche("a"), []);
});
test("Verzeichnis: ISINs gültig, Sektor und Region nur aus den Auswahllisten", () => {
  const regionen = [...P.REGIONEN, ...Object.values(P.LAENDER)], z = w.WERTPAPIERE.zeilen.split("\n"); assert.ok(z.length > 10000);
  for (const l of z) assert.ok(P.isinOk(l.split("\t")[0]), l);
  assert.ok(w.WERTPAPIERE.sektoren.every(s => !s || P.SEKTOREN.includes(s))); assert.ok(w.WERTPAPIERE.regionen.every(r => !r || regionen.includes(r)));
  const a = P.isin("US0378331005"); assert.deepEqual([a.cls, a.sector, a.region], ["Aktie", "Technologie", "USA"]);
});
test("ISIN-Prüfziffer", () => { assert.ok(P.isinOk("IE00B4L5Y983")); assert.ok(!P.isinOk("US0378331006")); assert.ok(!P.isinOk("US001")); });
test("Online-Prüfung übernimmt nur Treffer zur gesuchten ISIN", () => {
  const j = [{ found: true, security: { isin: "LU0323578657", name: "Muster Fonds", type: "fund", country: "LU" } }];
  assert.equal(P.ausKennung(j, "LU0323578657").cls, "Fonds"); assert.equal(P.ausKennung(j, "US0378331005"), null); assert.equal(P.ausKennung([{ found: false }], "US0378331005"), null);
});
