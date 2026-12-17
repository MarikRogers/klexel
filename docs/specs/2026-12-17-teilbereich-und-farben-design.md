# Teilbereiche im Tileset-Modus und Farben der Auswahl – Design

Stand: 2026-12-17 · Status: **umgesetzt** · Projekt: Klexel (`packages/klexel`) · ergänzt `2026-12-01-tileset-modus-design.md` und `2026-10-16-auswahl-design.md`

## 1. Teilbereiche einer Kachel kopieren

Bisher rastete bei aktivem Kachel-Raster jede Auswahl ein (Vorgabe „hart“), und ein Tipp wählte die ganze Kachel. Teilbereiche ließen sich nur über die Raster-Einstellungen (Einrasten „aus“) wählen.

Entschieden (vom Nutzer):

- **Standard ist frei:** Bei aktivem Raster wird das Rechteck pixelgenau aufgezogen, verschoben und skaliert. Ein Tipp verhält sich wie ohne Raster.
- **Umschalter „Kachel“** in der Auswahlleiste (nur sichtbar bei aktivem Raster) schaltet das bisherige Verhalten ein: Tipp wählt Kachel, Aufziehen/Verschieben/Skalieren rasten nach der Einstellung (aus/magnetisch/hart), Stempeln setzt an die Kachelecke und Ziehen stempelt kachelweise.
- **Platzieren frei:** Ohne „Kachel“ setzt Stempeln den Inhalt mittig unter den Finger, wie ohne Raster.
- Der Umschalter gilt für die Sitzung (nicht gespeichert). Langes Drücken/Rechtsklick öffnet das Kachelmenü weiterhin in beiden Modi.

Umsetzung: `selGrid()` bzw. `stampGrid()` in `src/klexel.ts` liefern ohne Kachel-Auswahl das Raster mit `snap: 'off'` bzw. `on: false`; die reinen Funktionen in `src/tiles/` bleiben unverändert.

## 2. Farben der Auswahl austauschen

- Button **„Farben“** in der Auswahlleiste (aktiv, sobald etwas ausgewählt ist). Über der Palette erscheint die Reihe **„Auswahl“** mit allen deckenden Farben der Auswahl (häufigste zuerst).
- **Antippen einer Farbe** der Reihe markiert sie; danach ersetzt eine **Palettenfarbe** oder 🎨 alle Pixel dieser Farbe in der Auswahl, auch nicht zusammenhängende. Erneutes Antippen hebt die Markierung auf.
- Ein Austausch ist **ein Undo-Schritt**. Danach bleibt die neue Farbe markiert, so lässt sich weiter tauschen.
- Wirkt auf die **aktive Ebene im aktuellen Frame** (wie alle Auswahl-Aktionen). Eine schwebende Auswahl wird vorher abgesetzt. Gesperrte oder ausgeblendete Ebene: bekannter Hinweis, nichts passiert.
- Reine Funktionen (getestet, `src/edit/recolor.ts`): `selectionColors(cel, mask)`, `recolorSelection(history, cel, mask, width, from, to)`.

## Nicht Teil dieser Änderung

- Austausch über alle Frames oder Ebenen.
- Farbe direkt im Farbwähler bearbeiten (live).
