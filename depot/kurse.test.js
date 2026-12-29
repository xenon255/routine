const { test } = require("node:test"), assert = require("node:assert/strict");
const zeile = (isin, price, zeit, x = {}) => JSON.stringify({ instrumentIdentificationCode: isin, price, tradingDateAndTime: zeit, priceCurrency: "EUR", priceNotation: "MONE", quantity: 5, ...x });
const A = "DE0007164600", B = "US0378331005";

test("Kursjob liest nur echte Euro-Umsätze", async () => {
  const { lesen } = await import("./kurse/holen.mjs"), t = "2026-01-05T10:00:01.123456789Z";
  assert.deepEqual(lesen([zeile(A, 200, t), zeile(A, 9, t, { priceCurrency: "USD" }), zeile(A, 99, t, { priceNotation: "PERC" }), zeile(A, 7, t, { quantity: 0 }), "kaputt", ""].join("\n")), [[A, 200, Date.parse(t)]]);
});
test("Der jüngste Umsatz zählt, Tageswechsel schreibt den Schlusskurs fort", async () => {
  const { lesen, einarbeiten, leer } = await import("./kurse/holen.mjs"), s = leer(), tag = (d, ...z) => einarbeiten(s, d, lesen(z.join("\n")));
  tag("2026-01-05", zeile(A, 201, "2026-01-05T10:00:50Z"), zeile(A, 200, "2026-01-05T10:00:10Z"));
  assert.equal(s.kurse.k[A][0], 201); assert.deepEqual(s.verlauf.tage, []);
  tag("2026-01-06", zeile(B, 230, "2026-01-06T09:00:00Z"));
  assert.deepEqual(s.verlauf, { v: 1, tage: ["2026-01-05"], k: { [A]: [201] } });
  tag("2026-01-07", zeile(A, 205, "2026-01-07T09:00:00Z"));
  assert.deepEqual(s.verlauf.k[B], [0, 230]); assert.equal(s.kurse.k[A][0], 205);
});
test("Großer Rückstand wird ausgedünnt, jüngste Minuten und Schlussauktion bleiben", async () => {
  const { ausduennen } = await import("./kurse/holen.mjs"), l = [];
  for (let m = 420; m < 1020; m++) for (const q of ["DETR", "DGAT"]) l.push({ q, zeit: `2026-01-05T${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}` });
  const r = ausduennen(l, 100); assert.ok(r.length <= 100 && r.length > 90); assert.deepEqual(r.slice(-30), l.slice(-30));
  assert.ok(r.some(a => a.q === "DETR" && a.zeit.endsWith("T16:35"))); assert.deepEqual([...r].sort((a, b) => a.zeit < b.zeit ? -1 : a.zeit > b.zeit ? 1 : 0), r);
  assert.equal(ausduennen(l.slice(0, 50), 100).length, 50);
});
