// Ausführen mit: node --test (im Ordner depot)
const { test } = require("node:test"), assert = require("node:assert/strict");
const E = require("./engine.js");
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const buy = (date, shares, price, x = {}) => ({ asset: "a", type: "buy", date, shares, price, ...x });
const sell = (date, shares, price, x = {}) => ({ asset: "a", type: "sell", date, shares, price, ...x });
const div = (date, amount, x = {}) => ({ asset: "a", type: "dividend", date, amount, ...x });
const A = p => ({ a: { id: "a", p } });

test("FIFO und Durchschnitt ergeben unterschiedliche realisierte Gewinne", () => {
  const tx = [buy("2024-01-01", 10, 100), buy("2024-02-01", 10, 200), sell("2024-03-01", 10, 250, { fee: 5 })];
  const run = m => { const b = new E.Book(m); tx.forEach(t => b.apply(t)); return b.get("a"); };
  near(run("fifo").realized, 1495); near(run("fifo").cost, 2000);
  near(run("avg").realized, 995); near(run("avg").cost, 1500);
});
test("Überverkauf wird erkannt, Kauf am selben Tag zählt zuerst", () => {
  assert.equal(E.validate([buy("2024-01-01", 5, 1), sell("2024-01-02", 6, 1)]).length, 1);
  assert.equal(E.validate([sell("2024-01-01", 5, 1), buy("2024-01-01", 5, 1)]).length, 0);
});
test("TTWROR ist unabhängig von Einzahlungen", () => {
  const s = E.series([buy("2024-01-01", 1, 100), buy("2024-01-03", 100, 110)], A({ "2024-01-02": 110, "2024-01-04": 121 }), E.dn("2024-01-04"));
  near(E.period(s).twr, 0.21); near(E.period(s).gain, 10 + 101 * 11);
});
test("Dividende, Gebühr und Steuer fließen in den Gewinn ein", () => {
  const s = E.series([buy("2024-01-01", 10, 100, { fee: 10 }), div("2024-01-05", 50, { tax: 12 })], A({}), E.dn("2024-01-10"));
  near(E.period(s).gain, 28); near(E.period(s).twr, 1000 / 1010 * 1038 / 1000 - 1);
});
test("Gewinnzerlegung stimmt mit dem Periodengewinn überein", () => {
  const tx = [buy("2024-01-01", 10, 100, { fee: 3 }), sell("2024-02-01", 4, 130, { fee: 2, tax: 20 }), div("2024-03-01", 15, { tax: 4 })];
  const s = E.series(tx, A({ "2024-03-10": 90 }), E.dn("2024-04-01")), b = new E.Book(); tx.forEach(t => b.apply(t));
  const p = b.get("a");
  near(p.shares * 90 - p.cost + p.realized + p.dividends - p.tax, E.period(s).gain);
});
test("Interner Zinsfuß", () => {
  near(E.xirr([[0, -100], [365, 110]]), 0.1); near(E.xirr([[0, -100], [365, 60]]), -0.4);
  near(E.xirr([[0, -100], [365, -100], [730, 231]]), 0.1);
  assert.equal(E.xirr([[0, -100]]), null);
});
test("Vollständiger Verkauf mit späterem Wiedereinstieg", () => {
  const s = E.series([buy("2024-01-01", 1, 100), sell("2024-01-02", 1, 120), buy("2024-01-10", 1, 50)], A({ "2024-01-11": 55 }), E.dn("2024-01-11"));
  near(E.period(s).twr, 1.2 * 1.1 - 1);
});
test("Monatsrenditen verketten sich zur Gesamtrendite", () => {
  const s = E.series([buy("2023-12-15", 1, 100)], A({ "2023-12-31": 105, "2024-01-20": 90, "2024-02-10": 120 }), E.dn("2024-02-15"));
  near(Object.values(E.monthly(s)).flat().reduce((f, r) => f * (1 + (r || 0)), 1), 1.2); near(E.drawdown(s), 90 / 105 - 1);
});
test("Prognose nutzt den heutigen Bestand", () => {
  const f = E.forecast([buy("2024-01-01", 10, 1), div("2024-06-01", 20), buy("2024-07-01", 10, 1)], E.dn("2024-12-01"));
  near(f[0].amount, 40); assert.equal(E.iso(f[0].day), "2025-06-01");
});
test("CSV: deutsche Zahlen, englische Zahlen, übersprungene Zeilen", () => {
  const now = E.dn("2025-01-01");
  const de = E.readTransactions('Datum;Typ;ISIN;Name;Stück;Kurs;Gebühr\n05.01.2024;Kauf;DE01;"A; B";1.000,5;12,30;1\n31.02.2024;Kauf;DE01;A;1;1;0', now);
  assert.deepEqual([de.rows[0].shares, de.rows[0].price, de.rows[0].name, de.skipped[0].line], [1000.5, 12.3, "A; B", 3]);
  const en = E.readTransactions("date,type,identifier,shares,price,amount,currency\n2024-01-05T10:00:00Z,Buy,X,0.125,2000,250,EUR\n2024-01-06,Dividend,X,0.125,8,1,EUR\n2024-01-06,Buy,X,1,8,8,USD", now);
  assert.equal(en.rows[0].shares, 0.125); assert.equal(en.rows[1].amount, 1); assert.equal(en.skipped.length, 1);
  assert.ok(E.readTransactions("foo;bar\n1;2").error);
});
