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

## Wertpapiere

- `wertpapiere.js`: Verzeichnis mit rund 12.500 Aktien, ETFs und Rohstoffpapieren, die an deutschen Börsen gelistet sind, mit ISIN, Sektor und Land. Quelle ist die [FinanceDatabase](https://github.com/JerBouma/FinanceDatabase) (MIT, `vendor/`). Neu bauen: `python3 kurse/verzeichnis.py <Pfad zum Repo>`.
- Neue Wertpapiere lassen sich nur aus Treffern wählen. Steht eine ISIN nicht im Verzeichnis, fragt die App die offene Kennungssuche von Eulerpool (ohne Schlüssel, übertragen wird die ISIN). Kryptowährungen sucht sie bei CoinGecko.
- Die Region von ETFs wird am Namen erkannt und bleibt ohne klaren Hinweis leer. Sektor und Region sind Auswahllisten und lassen sich ändern.

## Kurse

- **Börse (Standard):** Der Workflow `.github/workflows/depotbuch-kurse.yml` liest werktags etwa alle 15 Minuten die nach MiFID II kostenlosen, 15 Minuten verzögerten Handelsdaten der [Deutschen Börse](https://www.mds.deutsche-boerse.com/mds-en/real-time-data/Delayed-data) (Xetra, Tradegate, Frankfurt) und legt `kurse.json` und `verlauf.json` (40 Handelstage) im Branch `kurse` ab. Die App lädt immer die ganze Liste, Bestände verlassen den Browser nicht. Die Daten sind nur für nicht-kommerzielle Nutzung kostenlos.
- **CoinGecko:** Krypto, ohne Schlüssel. **Twelve Data:** optional mit eigenem Schlüssel, Fremdwährungen werden in Euro umgerechnet. Oder Kurse von Hand eintragen.
- **Kursentwicklung** in der Detailansicht (Tag, Woche, Monat, Jahr, gesamt): Aktien und ETFs als eingebettetes Diagramm von TradingView, erst nach Zustimmung und in einem Rahmen ohne Zugriff auf die App-Daten. Krypto über CoinGecko, der gesamte Verlauf großer Coins über Coinbase (Euro-Kurse, Bitcoin ab April 2015).
- Bei großem Rückstand dünnt der Kursjob ältere Minuten aus, weil die Börse Abrufe von GitHub aus begrenzt.
- Offene App: Abgleich alle fünf Minuten.
- Läuft im Fork: `FEEDURL` in `app.js` auf das eigene Repo ändern.

## Import vom Broker

Gelesen wird im Browser, es wird nichts hochgeladen. Vor der Übernahme zeigt eine Liste alle Buchungen zum Prüfen und Korrigieren.

- **PDF** (`broker.js`): Kauf-, Verkaufs- und Dividendenabrechnungen, auf Deutsch und teils auf Englisch. Der Parser sucht nach Beschriftungen statt nach festen Vorlagen und prüft Endbetrag, Abzüge und Kurs gegeneinander. Passt etwas nicht, ist der Beleg markiert und nicht vorausgewählt.
- **CSV** (`engine.js`): Spalten werden am Namen erkannt, auch mit vorangestellten Kontodaten.
- **Scalable Capital** hat eine eigene Erkennung für Kauf, Verkauf, Sparplan, Dividende, Zinszahlung, Laufzeitende und Knock-out sowie für den CSV-Export. Vorabpauschalen und Steuerkorrekturen werden abgelehnt.
- Nicht unterstützt: eingescannte PDFs, Anleihen mit Nennwert, Stornos als PDF, Kapitalmaßnahmen, Kontoauszüge.

PDFs liest [pdf.js](https://mozilla.github.io/pdf.js/) 4.10.38 (Apache-2.0, `vendor/`).

## Grenzen

- Keine Echtzeitkurse; GitHub startet geplante Läufe oft verspätet
- Kein Kursverlauf aus der Zeit, bevor der Kursjob lief
- Aktiensplits werden nicht automatisch verarbeitet
- Buchungen nur in Euro, kein Verrechnungskonto
- Daten und Schlüssel liegen im `localStorage` dieses Browsers; es gibt keine Synchronisierung zwischen Geräten
- Keine Steuerberechnung, keine Anlageberatung
