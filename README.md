# Pferd – Gangbild

Web-App zur Ganganalyse (Lahmheit) und Live-Überwachung der Box (Stehen, Liegen, Fressen) für eigene Pferde.

**App öffnen:** https://henningd1.github.io/Pferd/

Aktuelle Version: **V12** (unten in der App angezeigt).

## Funktionen
- **Ganganalyse:** Video vom Vortraben laden, Klebepunkte antippen, Abschnitt auswerten. Von vorn: Kopf (HDmin/HDmax, Vorhand), von hinten: Kruppe (PDmin/PDmax, Hinterhand). Seitenzuordnung über Fesselmarker, Gesamtbewertung mit Kompensationsregeln.
- **Box live:** USB-Kamera + KI-Modell (COCO-SSD, im Browser) erkennt Stehen, Liegen, Fressen. Alarme per Ton, Browser-Mitteilung und Handy (ntfy, optional E-Mail). Zeitstrahl, Tagesstatistik, Videoclips und Standbilder.
- **Tagebuch:** tägliche Beobachtungen per Auswahlfeldern (Befinden, Fressen, Kot, Gang, Hufe, Beine, Vitalwerte, Ereignisse), Auffälligkeiten markiert, CSV-Export. Eigene Werte direkt im Auswahlfeld; Kategorien, Felder und Werte in den Einstellungen sortier- und ausblendbar. Mit Bildern je Eintrag (lokal gespeichert, in der JSON-Sicherung enthalten).
- **Regelwerk:** alle Grenzwerte mit Begründung und Quelle, in der App anpassbar und exportierbar.

## Aufbau
| Datei | Inhalt |
|---|---|
| `index.html` | fertige App (eine Datei, wird von GitHub Pages ausgeliefert) |
| `src/regelwerk.js` | Regeln, Grenzwerte, Quellen |
| `src/signal.js` | Signalverarbeitung (Filter, Periode, Minima) |
| `src/gang.js` | Markererkennung, Ganganalyse, Bewertung |
| `src/boxlogik.js` | Zustandsautomat Box (Stehen/Liegen/Fressen, Alarme) |
| `src/tagebuch.js` | Tagebuch: Beobachtungsfelder, Auswahllisten, Auffälligkeiten | Mit Bildern je Eintrag (lokal gespeichert, in der JSON-Sicherung enthalten).
| `src/app.js`, `src/body.html`, `src/style.css` | Oberfläche |
| `build.py` | baut `index.html` aus `src/` (`python3 build.py`) |
| `test/` | Tests: `node test/kern.test.js`, `node test/box.test.js`, Browser-Test `test/e2e.py` |

## Hinweis
Die App zeigt Auffälligkeiten an, sie stellt keine Diagnose und ersetzt keine tierärztliche Untersuchung.
