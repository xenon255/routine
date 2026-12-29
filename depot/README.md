# Depotbuch

Portfolio-Tracker für Aktien, ETFs, Fonds und Krypto. Reines HTML, CSS und JavaScript ohne Build-Schritt und ohne Server.

- **Übersicht:** Depotwert, Einstand, Rendite je Zeitraum, Positionen, Aufteilung
- **Dividenden:** Monate im Jahresvergleich, Hochrechnung für zwölf Monate
- **Analyse:** Monatsrenditen, größter Rückgang, Gewinnbeiträge
- **Buchungen:** Kauf, Verkauf, Dividende, CSV-Import und -Export
- **Daten:** mehrere Depots, Sicherung, Kursabruf

## Starten

`python3 -m http.server` in diesem Ordner, dann `http://localhost:8000`. Auf GitHub Pages liegt die App unter `/depot/`.

Tests: `node --test engine.test.js`

## Rechenweise

- Einstand nach FIFO oder Durchschnitt, Kaufgebühren zählen zum Einstand
- Rendite: zeitgewichtet (TTWROR) auf Tagesbasis, nach Gebühren und Steuern
- Interner Zinsfuß: ab einem Jahr, annualisiert
- Ohne gepflegten Kurs gilt der letzte Buchungskurs

## Kurse

CoinGecko (Krypto, ohne Schlüssel) und Twelve Data (Aktien und ETFs, eigener Schlüssel). Fremdwährungen werden zum Tageskurs in Euro umgerechnet. Alternativ Kurse von Hand eintragen.

## Grenzen

- Aktiensplits werden nicht automatisch verarbeitet
- Buchungen nur in Euro, kein Verrechnungskonto
- Daten und Schlüssel liegen im `localStorage` dieses Browsers; es gibt keine Synchronisierung zwischen Geräten
- Keine Steuerberechnung, keine Anlageberatung
