# Depotbuch

Portfolio-Tracker für Aktien, ETFs, Fonds und Krypto. Reines HTML, CSS und JavaScript ohne Build-Schritt und ohne Server.

- **Übersicht:** Depotwert, Einstand, Rendite je Zeitraum, Positionen, Aufteilung
- **Dividenden:** Monate im Jahresvergleich, Hochrechnung für zwölf Monate
- **Analyse:** Monatsrenditen, größter Rückgang, Gewinnbeiträge
- **Buchungen:** Kauf, Verkauf, Dividende, Import aus PDF und CSV, CSV-Export
- **Daten:** mehrere Depots, Sicherung, Kursabruf

## Starten

`python3 -m http.server` in diesem Ordner, dann `http://localhost:8000`. Auf GitHub Pages liegt die App unter `/depot/`.

Tests: `node --test`

## Rechenweise

- Einstand nach FIFO oder Durchschnitt, Kaufgebühren zählen zum Einstand
- Rendite: zeitgewichtet (TTWROR) auf Tagesbasis, nach Gebühren und Steuern
- Interner Zinsfuß: ab einem Jahr, annualisiert
- Ohne gepflegten Kurs gilt der letzte Buchungskurs

## Kurse

CoinGecko (Krypto, ohne Schlüssel) und Twelve Data (Aktien und ETFs, eigener Schlüssel). Fremdwährungen werden zum Tageskurs in Euro umgerechnet. Alternativ Kurse von Hand eintragen.

## Import vom Broker

Gelesen wird im Browser, es wird nichts hochgeladen. Vor der Übernahme zeigt eine Liste alle Buchungen zum Prüfen und Korrigieren.

- **PDF** (`broker.js`): Kauf-, Verkaufs- und Dividendenabrechnungen, auf Deutsch und teils auf Englisch. Der Parser sucht nach Beschriftungen statt nach festen Vorlagen und prüft Endbetrag, Abzüge und Kurs gegeneinander. Passt etwas nicht, ist der Beleg markiert und nicht vorausgewählt.
- **CSV** (`engine.js`): Spalten werden am Namen erkannt, auch mit vorangestellten Kontodaten.
- **Scalable Capital** hat eine eigene Erkennung für Kauf, Verkauf, Sparplan, Dividende, Zinszahlung, Laufzeitende und Knock-out sowie für den CSV-Export. Vorabpauschalen und Steuerkorrekturen werden abgelehnt.
- Nicht unterstützt: eingescannte PDFs, Anleihen mit Nennwert, Stornos als PDF, Kapitalmaßnahmen, Kontoauszüge.

PDFs liest [pdf.js](https://mozilla.github.io/pdf.js/) 4.10.38 (Apache-2.0, `vendor/`).

## Grenzen

- Aktiensplits werden nicht automatisch verarbeitet
- Buchungen nur in Euro, kein Verrechnungskonto
- Daten und Schlüssel liegen im `localStorage` dieses Browsers; es gibt keine Synchronisierung zwischen Geräten
- Keine Steuerberechnung, keine Anlageberatung
