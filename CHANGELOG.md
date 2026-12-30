# Changelog

## 0.5.0

### Hinzugefügt
- Serien in der Heute-Ansicht („5 Tage in Folge“)
- Statistik unter dem Kalender: Quote im Monat, aktuelle Serie und Rekord je Gewohnheit
- Gruppen in einer Liste bearbeiten und sortieren, statt eine Nummer einzutippen
- PNG-Icons für den Home-Bildschirm

### Behoben
- Die App startet immer mit dem heutigen Tag, auch wenn sie über Nacht im Hintergrund lag
- Die Schaltfläche „Heute“ erscheint, sobald ein anderer Tag gewählt ist
- Eine ungültige Sicherungsdatei verändert die vorhandenen Daten nicht mehr; vor dem Einspielen wird nachgefragt
- Die Wochenleiste springt nicht mehr, wenn man in einer anderen Woche einen Tag antippt
- Der Plus-Knopf bleibt nach dem Sortieren über die Einstellungen sichtbar
- Monatliche Gewohnheiten am 29., 30. oder 31. sind in kürzeren Monaten am letzten Tag fällig
- Sortieren an einem Tag bringt Gewohnheiten, die an diesem Tag nicht fällig sind, nicht mehr durcheinander
- Der Service Worker löscht nur noch eigene Caches

## 0.4.1

### Behoben
- Ziehen über die Sortiergriffe funktioniert jetzt zuverlässig auf iPhone und iOS-PWAs
- Touchbewegungen werden während des Sortierens global verfolgt, auch wenn der Finger den Griff verlässt
- sichtbarer Platzhalter und schwebende Gewohnheitskarte während des Verschiebens
- größere Touchfläche der Sortiergriffe


## 0.4.0

### Hinzugefügt
- Heute-Schaltfläche außerhalb der aktuellen Woche
- expliziter Sortiermodus mit sichtbaren Griffen und Fertig-Schaltfläche
- Sortiermodus zusätzlich über Einstellungen erreichbar

### Überarbeitet
- Langdruck startet nach kurzer Rückmeldung den Sortiermodus, statt unmittelbar zu ziehen
- Reihenfolge wird beim Ziehen direkt und dauerhaft gespeichert
- Wechsel einer Gewohnheit in eine andere Gruppe korrigiert die Reihenfolge beider Gruppen
- Cache und Assets auf Version 4 angehoben

## 0.3.0

- Gewohnheiten und Gruppen bearbeiten und löschen
- haptisches Feedback
- Export und Import
