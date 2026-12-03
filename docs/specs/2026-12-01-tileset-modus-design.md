# Tileset-Modus – Design (Entwurf)

Stand: 2026-12-01 · Status: **abgestimmt; Phase 1–5 umgesetzt** (Pläne `../plans/2026-12-01-tileset-raster-einrasten.md`, `../plans/2026-12-01-tileset-kopieren.md`, `../plans/2026-12-03-tileset-werkbank.md`); Gerätetest Phase 1–3 am 2026-12-03 bestanden (Stempeln durch Ziehen bleibt, langes Drücken auf den Kacheln-Button unter iOS Safari geht); eingeschoben vor Phase 5 und umgesetzt 2026-12-03: Leinwandgröße ändern und Tileset anlegen im Dialog „Neu“ (`../plans/2026-12-03-leinwand-tileset-anlegen.md`); Phase 5 umgesetzt 2026-12-03 (`../plans/2026-12-03-tileset-mischen.md`); offen: Gerätetest Phase 4 und 5 und des Dialogs „Neu“ · Projekt: Klexel (`packages/klexel`) · baut auf `2026-10-16-auswahl-design.md` und `2026-10-18-auswahl-skalieren-design.md` auf · greift die Ideen „Kachelvorschau für nahtlose Texturen" (`../ideen/2026-10-18-mobil-zeichenhilfen.md`) und „8×8-Raster" (`../ideen/2026-10-18-werkbank.md`) auf

## Ziel

Klexel soll sich zum Zeichnen von **Tilesets** eignen: ein zusätzliches Kachel-Raster, Auswahlen, die an Kachellinien einrasten, kachelweises Kopieren und Werkzeuge für saubere Übergänge zwischen Kacheln.

Entschieden (vom Nutzer):

- **Raster:** Kachelbreite × Kachelhöhe plus Startversatz, pro Projekt gespeichert. Kein Abstand (Spacing/Margin) zwischen Kacheln.
- **Einrasten:** dreistufig umschaltbar: **aus / magnetisch / hart**.
- **Kopieren:** **Tippen wählt Kachel**, **Duplizieren-Button** (das Original bleibt stehen), **Stempeln per Tipp**.
- **Übergänge:** alle vier Varianten: **Naht bearbeiten**, **automatisch mischen**, **Kachelvorschau (Wrap)**, **Nachbarn-Vorschau**.

Ebenfalls entschieden (zweite Runde):

- Die vier Übergangs-Varianten laufen über **eine** gemeinsame Ansicht, die **Kachel-Werkbank**, sofern der Platz reicht. Sonst sind sie über ein **Kontextmenü** erreichbar (vom Nutzer bestätigt, siehe Abschnitt 4).
- Ein **Tipp auf eine leere (ganz transparente) Kachel** oder außerhalb des Bildes hebt die Auswahl auf; ein Tipp auf eine Kachel mit Inhalt wählt sie.
- **Stempeln durch Ziehen** wird als Versuch umgesetzt und am Gerät erprobt; es bleibt nur, wenn es sich bewährt. (Gerätetest 2026-12-03: bewährt, bleibt.)
- **Einrasten beim Skalieren** über die Griffe gehört zu Phase 2.

Nicht Teil dieser Spec:

- Abstand/Rand zwischen Kacheln (Spacing/Margin) beim Raster.
- Export für Tiled/Godot/LDtk (JSON, `.tsx`), Tilemap-Malen, Autotile-/Wang-Regeln, das Erkennen doppelter Kacheln.
- Einrasten beim Lasso und beim Zauberstab.

## Ausgangslage im Code (geprüft)

- Raster: nur das 1-px-Raster in `src/render/Viewport.ts` (`showGrid`, sichtbar ab Zoom 6), ein- und ausgeschaltet über den ▦-Button (`src/klexel.ts`). Die Einstellung wird nicht gespeichert.
- Verschieben: `SelectionSession.moveBy(dx, dy)` addiert relative Dokumentpixel. Es gibt kein Einrasten.
- Zwischenablage: intern (`Clip`); `paste(centerX, centerY)` setzt in die Mitte des sichtbaren Bereichs. Verschieben hebt die Auswahl an und lässt ein Loch, ein Duplizieren gibt es nicht.
- Speicherformat: `SavedState` Version 3 (`src/storage/state.ts`).

## Phasen

Die Phasen lassen sich einzeln ausliefern und bauen aufeinander auf.

| Phase | Inhalt | Aufwand (Schätzung) |
|---|---|---|
| 1 | Kachel-Raster: Einstellung, Darstellung, Speicherung | klein |
| 2 | Einrasten beim Verschieben und Rechteck-Aufziehen | klein bis mittel |
| 3 | Kopieren: Tippen wählt Kachel, Duplizieren, Stempeln | mittel |
| 4 | Kachel-Werkbank: Wrap-Vorschau, Nachbarn-Vorschau, Naht bearbeiten | groß |
| 5 | Automatisch mischen an einer Naht | mittel |

## 1. Kachel-Raster

- Einstellungen: `tileGrid: { on: boolean; w: number; h: number; ox: number; oy: number; snap: 'off' | 'magnet' | 'hard' }`. Breite und Höhe 1..`MAX_SIZE` (Vorgaben 8, 16, 32, dazu freie Eingabe); Versatz `0 ≤ ox < w`, `0 ≤ oy < h`.
- Bedienung: Ein neuer Button **Kacheln** in der oberen Leiste schaltet ein und aus. Langes Drücken (bzw. ein ⚙ im Popover) öffnet die Einstellungen: Vorgaben, B × H, Versatz, Einrasten. Der ▦-Button bleibt für das Pixelraster.
- Darstellung: Die Linien liegen auf `ox + k·w` bzw. `oy + k·h`. Sie sind kräftiger und farbig (z. B. halbtransparentes Cyan, 1 px) und werden **nach** dem Pixelraster und **vor** Auswahlrahmen und Griffen gezeichnet. Sie sind bei jedem Zoom sichtbar, solange eine Kachel auf dem Bildschirm mindestens ~4 px groß ist; sonst werden sie ausgeblendet. Angeschnittene Kacheln am Bildrand werden normal gezeichnet.
- Speicherung: als Eigenschaft `tileGrid` am `PixelDocument` (wie `fps` und `onion`) und als **optionales** Feld in `SavedState` Version 3, **ohne Versionssprung**. Geprüft: `parseState` lehnt unbekannte Felder nicht ab, ältere Klexel-Versionen laden neue Dateien also weiter (sie verlieren das Raster beim erneuten Speichern). Fehlt das Feld oder ist es ungültig, ist das Raster aus und die Datei lädt trotzdem. `changeKey` erfasst das Feld automatisch, weil es den Kopf per `JSON.stringify` bildet. Ändern der Rastereinstellung ist **kein** Undo-Schritt.

## 2. Einrasten

Gilt nur, wenn das Kachel-Raster an ist und `snap ≠ 'off'`.

- **Verschieben:** Die Geste merkt sich die **ungerastete** Wunschposition (Startposition plus Fingerverschiebung in Dokumentpixeln). Daraus wird jedes Mal die gerastete Position berechnet und per Differenz an `moveBy` übergeben. So entsteht kein Drift und kein Kleben.
  - **Hart:** Die linke obere Ecke des Auswahlrechtecks liegt immer auf einer Kachellinie (`ox + round((x − ox)/w)·w`, für y entsprechend). Die Auswahl springt kachelweise.
  - **Magnetisch:** Pro Achse wird geprüft, ob die linke **oder** die rechte Kante (oben/unten) näher als **10 Bildschirmpixel** an einer Linie liegt. Ist das so, rastet die nähere Kante ein; sonst bleibt die Bewegung pixelgenau frei. Die Schwelle hängt nicht vom Zoom ab, beträgt aber **mindestens 2 Dokumentpixel** (vom Nutzer entschieden), damit magnetisch auch bei hohem Zoom wirkt.
- **Rechteck aufziehen:** Bei „hart" deckt das Rechteck alle berührten Kacheln ganz ab. Bei „magnetisch" rasten die Ecken nur in der Nähe von Linien ein.
- **Skalieren über Griffe** (entschieden, Phase 2): Die bewegten Kanten rasten ein. Kantenbalken: Die bewegte Kante rastet hart bzw. magnetisch. Ecken bei „hart": Beide bewegten Kanten rasten, das Seitenverhältnis gibt dabei nach, weil kachelgenaue Größen wichtiger sind. Ecken bei „magnetisch": Von den beiden bewegten Kanten rastet die ein, die näher an einer Linie liegt (innerhalb der Schwelle); die andere Achse folgt proportional. (Geändert bei der Umsetzung: Die zuerst geplante „führende Achse" wurde durch die Rundung von `resizeBox` oft falsch bestimmt, sodass eine Kante 1 px neben der Linie nicht einrastete.) Grenzen wie bisher: 1..128, Gegenseite fest. (Regel für die Ecken: Vorschlag des Planers.)
- Reine Funktion (testbar): `snapBox(box, grid, mode, zoom): { x, y }` bzw. `snapRect(...)`.

## 3. Kopieren von Einzelbereichen

- **Tippen wählt Kachel:** Bei der Rechteck-Auswahl und aktivem Kachel-Raster wählt ein Tipp (unter der Tippschwelle) die ganze Kachel unter dem Finger aus, auf das Bild begrenzt. Der Modus gilt wie gewohnt: „Neu" ersetzt, „+" fügt Kacheln hinzu, „−" zieht ab. So lassen sich mehrere, auch nicht zusammenhängende Kacheln wählen.
  - **Abwählen** (entschieden): Ein Tipp auf eine Kachel ohne deckende Pixel (in der aktiven Ebene, aktueller Frame) oder außerhalb des Bildes hebt die Auswahl auf, im Modus „Neu". Bei „+" und „−" ändert ein Tipp auf eine leere Kachel nichts. Geprüft wird die **ganze Kachel**, nicht das Pixel unter dem Finger. Sonst ließe sich eine Figur mit transparenten Lücken nicht zuverlässig antippen (vom Nutzer bestätigt).
- **Duplizieren (neuer Button in der Auswahlleiste):**
  - Nicht schwebend: hebt eine **Kopie** an, die Quelle bleibt unverändert (neue Variante von `lift` ohne Löschen).
  - Schwebend: setzt die schwebende Auswahl ab und lässt eine Kopie an derselben Stelle schweben (wie Alt-Ziehen in Aseprite). Mehrfaches Tippen erzeugt so mehrere Kopien hintereinander.
  - Danach zieht man die Kopie an die Zielkachel, mit Einrasten.
- **Stempeln:** Ein neuer Umschalter **Stempeln** in der Auswahlleiste ist aktiv, sobald etwas in der Zwischenablage liegt. Im Stempelmodus setzt jeder Tipp den Inhalt der Zwischenablage so, dass seine linke obere Ecke an der linken oberen Ecke der angetippten Kachel liegt. Ist das Raster aus, landet der Inhalt mittig unter dem Finger.
  - Jeder Tipp ist **ein** Undo-Schritt. **Versuch:** Ziehen stempelt in jede neu berührte Kachel, und der ganze Zug ist ein Undo-Schritt. Das wird am Gerät erprobt (Konflikt mit Ein-Finger-Gesten, versehentliches Stempeln). Bewährt es sich nicht, entfällt es und nur Tippen bleibt. **Gerätetest 2026-12-03:** bewährt, bleibt.
  - Die Maske der Zwischenablage gilt, damit Lasso-Formen nur ihre Pixel setzen. Gesperrte oder ausgeblendete Ebenen zeigen den bekannten Hinweis.

## 4. Kachel-Werkbank (Wrap, Nachbarn, Naht)

**Platz:** Die Werkbank braucht das 3×3-Feld bei mindestens Zoom 2 (z. B. 16er-Kacheln: 96 × 96 Bildschirmpixel, 32er-Kacheln: 192 × 192). Passt das nicht auf den Bildschirm (große Kacheln, Querformat mit wenig Höhe), öffnet sich keine Werkbank. Stattdessen bietet ein **Kontextmenü** auf der Kachel (langes Drücken mit dem Auswahlwerkzeug) die Varianten einzeln an: Wrap-Vorschau als kleines Vorschaufenster (nur ansehen), „Naht mit … bearbeiten" (zeigt nur die zwei beteiligten Kacheln nebeneinander) und „Übergang erzeugen". Das Kontextmenü ist auch bei ausreichendem Platz der Einstieg in die Werkbank. (Vom Nutzer bestätigt.)

**Entschieden 2026-12-03 (vom Nutzer):** Nachbarplätze werden über ein **Mini-Blatt** belegt (Platz antippen → Blatt mit Kachel-Raster → Kachel antippen, auch „Platz leeren“). „Naht mit … bearbeiten“ heißt im Kontextmenü **„Naht rechts mit …“ / „Naht unten mit …“** und wählt den Partner ebenfalls im Mini-Blatt. Zusätzlich zum Kontextmenü gibt es in der Auswahlleiste einen Button **Kachel…**, sobald genau eine Kachel ausgewählt ist; er öffnet dasselbe Menü. Plan: `../plans/2026-12-03-tileset-werkbank.md`.

Eine eigene Ansicht **im Hauptbild** (Entscheidung 2026-12-03, statt eines Vollbild-Overlays: Werkzeugleiste, Palette, Undo und Zoom bleiben nutzbar; oben erscheint eine Werkbank-Leiste) mit einem **3×3-Feld aus Plätzen**, jeweils in Kachelgröße. Jeder Platz verweist auf eine **Quellkachel** im Bild (Spalte, Zeile im Kachel-Raster) oder ist leer. Nur verfügbar, wenn das Kachel-Raster an ist.

- **Wrap / Kachelvorschau:** Alle neun Plätze zeigen dieselbe Kachel (Voreinstellung beim Öffnen auf der ausgewählten bzw. angetippten Kachel). So sieht man die Nahtlosigkeit; Malen über einen Rand wirkt automatisch auf der Gegenseite.
- **Nachbarn-Vorschau:** Die Mitte ist die bearbeitete Kachel; die acht Nachbarplätze belegt man durch Antippen eines Platzes und dann einer Kachel im Bild (Auswahlstreifen bzw. Mini-Blatt). Typisch: links Gras, rechts Weg.
- **Naht bearbeiten:** Man malt mit den normalen Werkzeugen **über die Grenze zwischen zwei Plätzen**. Die Pixel werden in die jeweiligen **Quellkacheln** zurückgeschrieben, auch wenn diese im Blatt nicht nebeneinanderliegen.
- **Technik (Vorschlag):** Die Werkbank ist intern ein temporäres `PixelDocument` (3w × 3h). Beim Öffnen und nach jedem Strich wird es aus den Quellkacheln gefüllt. Am Ende eines Strichs (für Live-Wrap bei jedem Pointermove) werden **nur die geänderten Pixel** per Diff in die Quellen geschrieben, als **ein** History-Schritt im echten Dokument. Danach werden alle Plätze neu gefüllt. Steht dieselbe Quelle in mehreren Plätzen und malt ein Strich darin widersprüchlich, gewinnt der zuletzt geschriebene Pixel. Vorteil: Alle vorhandenen Werkzeuge funktionieren ohne Umbau.
- Bearbeitet wird die **aktive Ebene im aktuellen Frame**; angezeigt wird das Gesamtbild. Gesperrte oder ausgeblendete Ebene: Bearbeiten ist blockiert, die Vorschau bleibt.
- Die Belegung der Plätze wird **nicht** gespeichert (gilt nur für die Sitzung).

**Umgesetzt 2026-12-03** (Plan `../plans/2026-12-03-tileset-werkbank.md`). Abweichungen von diesem Abschnitt:
- **Darstellung im Hauptbild** statt Vollbild-Overlay (siehe oben). Während die Werkbank offen ist, sind Ebenen, Frames, Datei-Aktionen, der Kacheln-Button und das Auswahlwerkzeug gesperrt.
- **Technik:** Statt Diff am Strichende schreibt eine eigene History der Werkbank (`BenchHistory`) jeden Pixel sofort in die echte History des Blatts. Plätze mit derselben Quelle werden sofort gespiegelt (Live-Wrap), ein Strich ist ein Undo-Schritt. Pixel ohne Quelle (leerer Platz, außerhalb des Bildes) bleiben bis zum Strichende nur in der Werkbank. Gespiegelt wird immer der tatsächliche Blatt-Wert, damit Werkbank und Blatt nicht auseinanderlaufen; sonst konnte der Flood-Fill endlos laufen.
- **Belegen der Nachbarplätze** über den Umschalter „Plätze“: Tipp auf einen Platz öffnet das Mini-Blatt.
- Die **Naht-Werkbank** (zwei Plätze, auch entfernte Kacheln) ist neben dem Kontextmenü-Einstieg vollwertig nutzbar. Die Wrap-Vorschau ist ein reines Ansichtsfenster.
- **Rechte Maustaste** im Auswahlwerkzeug: Rechtsklick auf eine Kachel öffnet das Kachelmenü wie langes Drücken. Ein Tipp oder Aufziehen mit rechts entfällt.

## 5. Automatisch mischen

Ein Werkzeug in der Werkbank: Man tippt eine **Naht** zwischen zwei belegten Plätzen an (senkrecht oder waagrecht) und wählt **Übergang erzeugen**.

- Parameter: **Breite** (1..halbe Kachelgröße, je Seite) und **Muster**: geordnetes Dithering (Bayer 2×2 / 4×4), Rauschen (mit Seed, „Würfeln" erzeugt eine neue Variante) oder Stufen (gezackte Kante).
- Wirkung: Innerhalb des Bandes wird jedes Pixel entweder aus A oder aus B übernommen; die Wahrscheinlichkeit für B steigt über das Band an. **Es entstehen keine neuen Farben**, die Pixelart bleibt sauber, und man kann danach von Hand nacharbeiten.
- Ergebnis wie ein Strich: wird in die Quellkacheln geschrieben, ein Undo-Schritt, mit Live-Vorschau vor dem Bestätigen.
- Reine Funktion (testbar): `blendSeam(a, b, w, h, axis, width, pattern, seed): { a: Uint32Array; b: Uint32Array }`.

**Entschieden 2026-12-03 (vom Nutzer):** Einstieg über den Button **Übergang** in der Naht-Werkbank und über **„Übergang rechts/unten mit …“** im Kachelmenü; kein Antippen einzelner Nähte in der 3×3-Ansicht. Die **Seiten** sind wählbar: A, B oder beide (Vorgabe beide). Bedienung über eine **Leiste über der Fläche** mit Vorschau direkt in der Werkbank. Ein Pixel, das B nimmt, bekommt B an derselben Kachelkoordinate. Plan: `../plans/2026-12-03-tileset-mischen.md`.

**Umgesetzt 2026-12-03.** Abweichungen von diesem Abschnitt:
- **Muster-Koordinate:** quer zur Naht zählt der **Abstand zur Naht** innerhalb der Kachel, nicht die Position im Band. So mischen bei Bayer beide Seiten gleich stark; vorher mischte 2×2 bei Breite 2 nur auf der B-Seite.
- **Bayer** ist je Spalte nicht exakt: Der Anteil weicht um bis zu 5/16 von der Wahrscheinlichkeit ab, weil jede Spalte nur 4 der 16 Schwellen sieht. Das klassische Muster bleibt.
- **Vorschau:** Sie steht nur im Werkbank-Dokument, nie im Blatt. Speichern sieht sie also nicht.
- **Während der Vorschau** malt ein Finger nicht, Undo/Redo sind gesperrt, Zoom geht. Werkzeugwechsel ist erlaubt (harmlos).
- **Naht mit derselben Kachel:** Hinweis statt Übergang (er würde nichts ändern).
- **Fehler aus Phase 4 behoben:** Der nachgereichte Klick nach langem Drücken löste einen Eintrag des Kachelmenüs aus.

## Tests (Vitest, Node)

- `snapBox`/`snapRect`: hart (Vielfache mit Versatz, negative Koordinaten), magnetisch (Schwelle in Bildschirmpixeln bei verschiedenen Zooms, nähere Kante gewinnt, außerhalb der Schwelle frei), aus.
- Verschiebe-Geste: kein Drift über viele kleine Bewegungen; die gerastete Position folgt der Wunschposition.
- Tippen wählt Kachel: angeschnittene Randkachel, Modi Neu/+/−, Versatz.
- Duplizieren: Quelle bleibt erhalten; schwebend → ein Absetzen + neue schwebende Kopie; Undo-Schritte.
- Stempeln: Position an der Kachelecke, Maske beachtet, ein Undo-Schritt pro Tipp bzw. Zug, gesperrte Ebene.
- Werkbank: Diff-Rückschreiben in nicht benachbarte Quellen; Wrap (gleiche Quelle in 9 Plätzen); ein History-Schritt pro Strich; leere Plätze sind nicht beschreibbar.
- `blendSeam`: nur Farben aus A und B; Breite 1 und Maximum; gleicher Seed → gleiches Ergebnis; Bayer-Muster deterministisch.
- Speicherung: `tileGrid` wird gespeichert und geladen; alte Dateien ohne Feld laden mit Raster aus; ungültige Werte werden verworfen.

## Offene Punkte

1. **Rasterlinien im Export** (z. B. als Hilfsbild): nicht vorgesehen.
2. Teilen-Link (`src/share`): nimmt das Raster vorerst nicht mit.
