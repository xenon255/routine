// Ausführen mit: node --test  (alle Belege sind frei erfunden)
const { test } = require("node:test"), assert = require("node:assert/strict");
const B = require("./broker.js"), E = require("./engine.js");
const pick = (d, ...k) => k.map(x => d[x]);

const KAUF = `Musterbank AG
Wertpapierabrechnung Kauf
ISIN (WKN) DE0007164600 (716460)
Wertpapierbezeichnung Musterwert SE
Nominale Stück 12,5
Kurs EUR 100,40
Ausführungstag / -zeit 03.02.2025 um 10:11:12 Uhr
Kurswert EUR 1.255,00
Provision EUR 4,90
Endbetrag zu Ihren Lasten EUR 1.259,90`;
const VERKAUF = `Beispielbroker
WERTPAPIERABRECHNUNG
Limit-Order Verkauf am 10.03.2025, um 12:00 Uhr
POSITION ANZAHL PREIS BETRAG
Musterfirma Inc. 10 Stk. 50,00 EUR 500,00 EUR
ISIN: US0378331005
GESAMT 500,00 EUR
Fremdkostenzuschlag -1,00 EUR
Kapitalertragsteuer -20,00 EUR
Solidaritätszuschlag -1,10 EUR
GESAMT 477,90 EUR`;
const DIVIDENDE = `Musterbank AG
Dividendengutschrift
ISIN (WKN) US0378331005 (865985)
Wertpapierbezeichnung Musterfirma Inc.
Nominale 40,00 Stück
Zins-/Dividendensatz 0,55 USD
Zahltag 14.02.2025
Brutto USD 22,00
QuSt 15,00 % (EUR 3,00) USD 3,30
Umg. z. Dev.-Kurs (1,100000) EUR 17,00
Gesamtbetrag zu Ihren Gunsten EUR 17,00`;

test("Kauf mit Provision", () => {
  const d = B.parseDoc(KAUF);
  assert.deepEqual(pick(d, "type", "date", "isin", "name", "shares", "price", "fee", "tax", "hints"), ["buy", "2025-02-03", "DE0007164600", "Musterwert SE", 12.5, 100.4, 4.9, 0, []]);
});
test("Verkauf mit Steuern", () => {
  const d = B.parseDoc(VERKAUF);
  assert.deepEqual(pick(d, "type", "date", "name", "shares", "price", "fee", "tax", "hints"), ["sell", "2025-03-10", "Musterfirma Inc.", 10, 50, 1, 21.1, []]);
});
test("Dividende in Fremdwährung", () => {
  const d = B.parseDoc(DIVIDENDE);
  assert.deepEqual(pick(d, "type", "date", "amount", "tax", "hints"), ["dividend", "2025-02-14", 20, 3, []]);
});
test("Unstimmige Beträge werden markiert, nicht still übernommen", () => {
  assert.ok(B.parseDoc(KAUF.replace("Provision EUR 4,90\n", "")).hints.includes("Beträge passen nicht zusammen"));
  assert.ok(B.parseDoc(KAUF.replace("DE0007164600", "DE0007164601")).hints.includes("ISIN nicht gefunden"));
});
test("Nicht unterstützte Dokumente werden abgelehnt", () => {
  for (const t of ["", "Stornierung\n" + KAUF, "Kontoauszug 01.01.2025 bis 31.01.2025, Musterbank AG, Seite 1 von 3", KAUF.replace("Kauf", "Umtausch")]) assert.ok(B.parseDoc(t).error, t.slice(0, 30));
});
test("Datumsangaben und Kontonummern sind keine Beträge", () => {
  assert.deepEqual(B.money("Valuta 13.03.2017 EUR 208,95").map(m => m.v), [208.95]);
  assert.deepEqual(B.money("19.08.2019 123450042 EUR 150,01").map(m => m.v), [150.01]);
  assert.deepEqual(B.money("4,00 Stk. 216,00 EUR 864,00 EUR").map(m => m.v), [216, 864]);
});
test("PDF-Textstücke werden zeilenweise sortiert", () => {
  assert.equal(B.toLines([{ str: "EUR", x: 50, y: 10.4, w: 10 }, { str: "Kurs", x: 0, y: 10, w: 20 }, { str: "Kopf", x: 0, y: 90, w: 20 }]), "Kopf\nKurs EUR");
});
test("CSV: Kontosicht mit negativen Käufen, Storno und Status", () => {
  const r = E.readTransactions(`date;type;name;symbol;shares;price;amount;fee;tax;currency;status
2025-01-02;BUY;Muster;US0378331005;2;10,00;-20,00;-1,00;;EUR;Executed
2025-01-03;BUY;Muster;US0378331005;2;10,00;-20,00;;;EUR;Cancelled
2025-02-01;DIVIDEND;Muster;US0378331005;2;;5,00;;-1,25;EUR;
2025-02-02;DIVIDEND;Muster;US0378331005;2;;-5,00;;1,25;EUR;
2025-02-03;DIVIDEND;Muster;US0378331005;2;;5,00;;-1,00;EUR;`, E.dn("2025-06-01"));
  assert.equal(r.rows.length, 2); assert.equal(r.rows[1].tax, 1); assert.equal(r.skipped.length, 1);
});
test("CSV: Vorspann, Vorzeichen statt Typ, Eurobetrag bei Fremdwährung", () => {
  const r = E.readTransactions(`Depot;12345\n\nDatum,Produkt,ISIN,Anzahl,Kurs,,Wert,,Transaktionskosten,\n03-02-2025,Muster,US0378331005,4,"110,00",USD,"-400,00",EUR,"-2,00",EUR\n04-02-2025,Muster,US0378331005,-1,"100,00",EUR,"100,00",EUR,,`, E.dn("2025-06-01"));
  assert.deepEqual(r.rows.map(q => [q.type, q.shares, q.price, q.fee]), [["buy", 4, 100, 2], ["sell", 1, 100, 0]]);
});

const SC = (titel, zeilen) => `Scalable Capital Bank GmbH
Erika Beispiel Datum 05.03.2025
${titel}
${zeilen}
Scalable Capital Bank GmbH HRB 217778 Geschäftsführer: Aufsichtsrat: Seite`;
const scTrade = z => SC("Wertpapierabrechnung", `Ausführung 03.03.2025 10:00:00 Geschäft 123456
Typ Wertpapier Anzahl Kurs Betrag
${z}
Der Betrag wird mit dem Verrechnungskonto DE00 (Valuta: 05.03.2025) verrechnet.`);
test("Scalable: Kauf mit umbrochenem Namen und zerlegter Gebührenzeile", () => {
  const d = B.parseDoc(scTrade(`Kauf Musterfonds Welt Aktien Nachhaltig 2,50 Stk. 40,00 EUR 100,00 EUR
(Acc)
US0378331005
+0,99
Ordergebühren
EUR
Belastung 100,99 EUR`));
  assert.deepEqual(pick(d, "type", "date", "name", "shares", "price", "fee", "tax", "hints"), ["buy", "2025-03-03", "Musterfonds Welt Aktien Nachhaltig (Acc)", 2.5, 40, .99, 0, []]);
});
test("Scalable: Verkauf mit Steuer und mit Steuererstattung", () => {
  const v = s => B.parseDoc(scTrade(`Verkauf Musterfirma 1.000,00 Stk. 1,50 EUR 1.500,00 EUR\nUS0378331005\nOrdergebühren -0,99 EUR\n${s}`));
  assert.deepEqual(pick(v("Steuern -10,00 EUR\nGutschrift 1.489,01 EUR"), "type", "shares", "fee", "tax", "hints"), ["sell", 1000, .99, 10, []]);
  assert.deepEqual(pick(v("Steuern +10,00 EUR\nGutschrift 1.509,01 EUR"), "fee", "tax", "hints"), [.99, -10, []]);
});
test("Scalable: englischer Beleg mit Tausenderkomma", () => {
  const d = B.parseDoc(SC("Contract note", `Execution 03.03.2025 10:00:00 Exchange ID 1\nBuy Sample Corp 1,000.00 pc. 2.50 EUR 2,500.00 EUR\nUS0378331005\nFinancial transaction taxes +5.00 EUR\nDebit 2,505.00 EUR`));
  assert.deepEqual(pick(d, "type", "date", "shares", "price", "fee", "tax", "hints"), ["buy", "2025-03-03", 1000, 2.5, 0, 5, []]);
});
test("Scalable: Dividende in Dollar mit Quellensteuer und Steuer", () => {
  const d = B.parseDoc(SC("Dividende", `Berechtigtes Wertpapier Musterfirma Inc.\nISIN US0378331005\nBerechtigte Anzahl 20\nEx Tag 10.02.2025
03.03.2025 04.03.2025 Gutschrift 0,55 USD 20 10,00 EUR\nUSD / EUR 1,1000\nAusländische Quellensteuer -1,50 EUR\nSteuern -1,06 EUR\nGesamtbetrag 7,44 EUR\nErmittlung steuerrelevante Erträge\nKapitalertragsteuer 1,00 EUR`));
  assert.deepEqual(pick(d, "type", "date", "amount", "fee", "tax", "hints"), ["dividend", "2025-03-04", 10, 0, 2.56, []]);
});
test("Scalable: umbrochene Beschriftung in schmaler Spalte", () => {
  const d = B.parseDoc(SC("Dividende", `Berechtigtes Musterfonds Welt\nWertpapier\nISIN US0378331005\nBerechtigte 2,50\nAnzahl
12.03.2025 13.03.2025 Gutschrift 0,55 USD 2,50 1,25 EUR\nUSD / EUR 1,1000\nSteuern -0,20 EUR\nGesamtbetrag 1,05 EUR`));
  assert.deepEqual(pick(d, "name", "amount", "tax", "hints"), ["Musterfonds Welt", 1.25, .2, []]);
});
test("Scalable: falsche Summe wird markiert, Vorabpauschale und Kontoauszug abgelehnt", () => {
  assert.ok(B.parseDoc(scTrade("Kauf Muster 1,00 Stk. 10,00 EUR 10,00 EUR\nUS0378331005\nBelastung 12,00 EUR")).hints.length);
  assert.match(B.parseDoc(SC("Vorabpauschale", "für Muster (US0378331005) Berechtigte Anzahl 1 Steuerbelastung 0,01 EUR")).error, /Vorabpauschale/);
  assert.match(B.parseDoc(SC("Kontoauszug", "Zeitraum 01.02.2025 - 28.02.2025 Kontostand 10,00 EUR Kauf eines Finanzinstruments")).error, /CSV/);
});
test("Scalable: CSV-Export", () => {
  const r = E.readTransactions(`date;time;status;reference;description;assetType;type;isin;shares;price;amount;fee;tax;currency
2025-03-03;10:00:00;Executed;"SCAL1";"Musterfonds Welt";Security;Savings plan;US0378331005;2,5;40,00;-100,00;0,00;0,00;EUR
2025-03-04;10:00:00;Executed;"SCAL2";"Musterfonds Welt";Security;Buy;US0378331005;1.000;40,00;-40.000,00;0,99;0,00;EUR
2025-03-05;10:00:00;Cancelled;"SCAL3";"Musterfonds Welt";Security;Buy;US0378331005;1;40,00;-40,00;0,99;0,00;EUR
2025-03-06;01:00:00;Executed;"WWUM1";"Musterfonds Welt";Cash;Distribution;US0378331005;;;12,34;0,00;0,00;EUR
2025-03-07;01:00:00;Executed;"X";"Einzahlung";Cash;Deposit;;;;500,00;0,00;0,00;EUR
2025-03-08;01:00:00;Executed;"X";"Musterfonds Welt";Security;Security transfer;US0378331005;5;0,00;0,00;0,00;0,00;EUR`, E.dn("2025-06-01"));
  assert.deepEqual(r.rows.map(q => [q.type, q.shares, q.price, q.amount, q.fee]), [["buy", 2.5, 40, 0, 0], ["buy", 1000, 40, 0, .99], ["dividend", 0, 0, 12.34, 0]]);
  assert.equal(r.rows[0].name, "Musterfonds Welt"); assert.equal(r.skipped.length, 3); assert.match(r.skipped[2].why, /von Hand/);
});
