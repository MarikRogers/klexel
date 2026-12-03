# Tileset-Modus, Phase 4 (Kachel-Werkbank) Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for tracking. Arbeite die Tasks der Reihe nach ab; jeder Task endet grün (Tests + Typprüfung) und mit einem Commit.

**Goal:** Kacheln lassen sich in einer Werkbank nahtlos bearbeiten. Die Werkbank bietet:
- **Wrap:** dieselbe Kachel 3×3
- **Nachbarn:** frei belegbare Plätze um die Kachel
- **Naht:** zwei beliebige Kacheln nebeneinander oder übereinander

Gemalt wird mit den normalen Werkzeugen über die Platzgrenzen hinweg. Die Pixel landen in den Quellkacheln des Blatts, ein Strich ist ein Undo-Schritt.

**Architecture:**
- **Reine Funktionen** in `packages/klexel/src/tiles/bench.ts`: Belegung der Plätze, Abbildung Werkbank-Pixel → Blatt-Pixel, Füllen, Platzbedarf.
- **`BenchHistory`** (`tiles/benchHistory.ts`, Unterklasse von `History`) leitet jeden Schreibzugriff auf die Werkbank in die echte History des Blatts um. Plätze mit derselben Quelle spiegelt sie sofort (Live-Wrap). Deshalb brauchen Stift, Radierer, Füllen, Formen, Pipette und der Präzisionscursor keinen Umbau.
- **In `klexel.ts`** zeigt die Werkbank sich im Hauptbild: `doc`, `history` und `view` werden für die Dauer auf das Werkbank-Dokument umgebunden, das Blatt bleibt in `sheet`.
- **Neue UI:**
  - Werkbank-Leiste
  - Mini-Blatt (Kachelwahl)
  - Kachelmenü (Kontextmenü)
  - Wrap-Vorschaufenster

**Tech Stack:** TypeScript, Vite, Vitest (Node, ohne DOM), keine neuen Abhängigkeiten.

**Spec:** `../specs/2026-12-01-tileset-modus-design.md`, Abschnitt 4. Baut auf Phase 1–3 auf. Phase 5 (Übergang erzeugen) gehört nicht dazu.

## Entscheidungen (vom Nutzer, 2026-12-03)

- **Darstellung im Hauptbild** statt eigenem Overlay. Werkzeugleiste, Palette, Undo/Redo, Zoom und Präzisionscursor bleiben nutzbar. Oben erscheint eine Werkbank-Leiste.
- **Nachbarn belegen über ein Mini-Blatt:** Platz antippen, dann zeigt ein Fenster das ganze Blatt mit Kachel-Raster, dort Kachel antippen. „Platz leeren" ist ebenfalls möglich.
- **Naht-Partner bei wenig Platz:** Das Kachelmenü bietet „Naht rechts mit …" und „Naht unten mit …". Beide öffnen das Mini-Blatt, danach erscheint eine Werkbank mit zwei Plätzen.
- **Sichtbarer Einstieg:** Ist bei Kachel-Raster genau eine Kachel ausgewählt, zeigt die Auswahlleiste einen Button **Kachel…**. Er öffnet dasselbe Kachelmenü wie langes Drücken bzw. Rechtsklick auf eine Kachel mit dem Auswahlwerkzeug.

## Global Constraints

- **Voraussetzungen:** Die Werkbank gibt es nur bei aktivem Kachel-Raster. Bearbeitet wird die **aktive Ebene im aktuellen Frame**. Angezeigt wird das Gesamtbild (alle sichtbaren Ebenen mit Deckkraft).
- **Gesperrte oder ausgeblendete Ebene:** Die Werkbank öffnet, Malen zeigt wie im Blatt den Hinweis „Ebene gesperrt" bzw. „Ebene ausgeblendet" (`drawBlockReason` auf dem Werkbank-Dokument, das die Ebeneneigenschaften übernimmt).
- **Abbildung:** Platz `(c, r)` mit Quelle `(tx, ty)` bildet Werkbank-Pixel `(c·w + u, r·h + v)` auf Blatt-Pixel `tileRect(tx, ty) + (u, v)` ab. Pixel außerhalb des Bildes, etwa bei einer angeschnittenen Randkachel, und **leere Plätze** haben keine Quelle.
- **Schreiben ohne Quelle:** Ein Schreibzugriff ohne Quelle landet nur im Werkbank-Dokument, nie im Blatt. Beim nächsten Neufüllen wird er verworfen. Das ist nötig, damit Füllen terminiert: der Flood-Fill liest das Werkbank-Dokument.
- **Ein Strich ist ein Undo-Schritt im Blatt:** `BenchHistory.begin/commit/cancel` rufen die echte History. Undo/Redo in der Werkbank sind Undo/Redo des Blatts, danach wird die Werkbank neu gefüllt.
- **Live-Wrap:** Jeder Schreibzugriff mit Quelle schreibt sofort in alle Werkbank-Plätze mit derselben Quelle. Widersprechen sich zwei Positionen derselben Quelle in einem Strich, gewinnt der zuletzt geschriebene Pixel.
- **Platzbedarf:**
  - Die 3×3-Werkbank öffnet nur, wenn `3·w·2 ≤ Breite` und `3·h·2 ≤ Höhe` der Zeichenfläche (Zoom 2).
  - Die Naht-Werkbank mit zwei Plätzen öffnet immer (Zoom ≥ 1; bei höchstens 128er-Kacheln sind das höchstens 256 px).
  - Die Wrap-Vorschau ist ein reines Ansichtsfenster und passt sich der Fenstergröße an.
- **Belegung nur für die Sitzung:** Die Belegung der Plätze wird nicht gespeichert. `SavedState` bleibt unverändert.
- **Während die Werkbank offen ist, gesperrt** (Buttons `disabled`):
  - Ebenen, Frames
  - Neu, PNG laden, Foto, Konsolenimport, Teilen, PNG speichern
  - Kachel-Raster-Button
  - Auswahlwerkzeug

  Ausnahme: Speichern (`flushSave`/`snapshot`/`thumbnail`) läuft immer über `sheet`.
- **Die Werkbank schließt** bei „Fertig", bei Esc, bei `attach` (neues Projekt oder Import) und bei `destroy`.
- Tests: `npm test` im Repo-Wurzelordner; Typprüfung `npm run typecheck`. Branch: `claude/gallant-hopper-37t4ea`.

## Review Focus

- **Rückschreiben** in nicht benachbarte Quellen; Wrap mit neun gleichen Quellen; genau ein Undo-Schritt pro Strich; Abbruch (zweiter Finger) hinterlässt nichts. → Task 2.
- **Füllen über einen leeren Platz** und über eine angeschnittene Randkachel terminiert und schreibt nichts außerhalb der Quellen. → Task 2.
- **Pixel-Perfect-Stift (`unset`)** über eine Platzgrenze, Präzisionscursor mit `dropLast`. → Task 2.
- **Umbinden** von `doc`/`history`/`view`: Kein Pfad speichert, exportiert oder teilt das Werkbank-Dokument; nach „Fertig" stehen Zoom und Pan des Blatts wie vorher. → Task 3.
- **Langes Drücken** im Auswahlwerkzeug: Ein normaler Tipp (Kachel wählen) und das Aufziehen verhalten sich wie vorher. → Task 5.

---

### Task 1: Werkbank-Hilfsfunktionen

**Files:**
- Create: `packages/klexel/src/tiles/bench.ts`
- Test: `packages/klexel/src/tiles/bench.test.ts`

**Steps:**
- [x] Tests zuerst, dann umsetzen:
  - `type TileRef = { tx: number; ty: number }`
  - `interface BenchLayout { cols: number; rows: number; slots: Array<TileRef | null> }` (Index `r·cols + c`)
  - `wrapLayout(t)`: 3×3, alle Plätze `t`
  - `neighborLayout(grid, t, width, height)`: 3×3, Mitte `t`, die übrigen Plätze die echten Nachbarn im Blatt. Ein Nachbar außerhalb des Bildes (keine Überlappung mit dem Bild) bleibt `null`.
  - `seamLayout(a, b, dir: 'right' | 'down')`: 2×1 bzw. 1×2
  - `benchSize(layout, grid)` → `{ width: cols·w, height: rows·h }`
  - `benchSource(layout, grid, width, height, bx, by)` → Blatt-Pixel `{ x, y }` oder `null` (leerer Platz, außerhalb des Bildes, außerhalb der Werkbank)
  - `sameSource(layout, grid, width, height, sx, sy)` → alle Werkbank-Pixel mit dieser Quelle (für das Spiegeln)
  - `fillBench(layout, grid, sheet, bench)`:
    - übernimmt Ebenen (IDs, Name, Sichtbarkeit, Sperre, Deckkraft) und die aktive Ebene
    - kopiert je Ebene die Pixel des **aktuellen Frames** des Blatts
    - Pixel ohne Quelle werden transparent
  - `benchFits(layout, grid, stageW, stageH, minZoom)` → boolean
  - `selectedTile(grid, bounds, width, height)` → `TileRef | null`: Die Auswahlgrenzen entsprechen genau einer (auf das Bild beschnittenen) Kachel.
- [x] Tests decken ab:
  - Versatz und angeschnittene Randkachel
  - Wrap mit neun gleichen Quellen (`sameSource` liefert neun Positionen)
  - Nachbarn am Bildrand
  - Naht in beiden Richtungen
  - `fillBench` mit zwei Ebenen, unsichtbarer Ebene und anderem Frame
  - `selectedTile` mit Rechteck kleiner als eine Kachel (`null`)
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: 21 Tests in `bench.test.ts`, alle grün (Klexel 646, gesamt 1601), Typprüfung fehlerfrei. Mutationsprüfung von Hand: acht Mutationen (Bildgrenze in `benchSource`, Bildprüfung der Nachbarn, aktueller Frame, Ebeneneigenschaften, Größenprüfung in `selectedTile`, Kachelprüfung in `sameSource`, Höhe in `benchFits`, Altpixel beim Neufüllen) machen je mindestens einen Test rot. Abweichung: Bei einer Ebene, die gesperrt und ausgeblendet ist, meldet `drawBlockReason` `locked` (gesperrt hat Vorrang, wie im Blatt). `selectedTile` prüft nur die Grenzen; eine Lasso-Auswahl mit denselben Grenzen gilt ebenfalls als Kachel (harmlos: sie öffnet nur das Kachelmenü).

### Task 2: `BenchHistory`

**Files:**
- Create: `packages/klexel/src/tiles/benchHistory.ts`
- Test: `packages/klexel/src/tiles/benchHistory.test.ts`

**Steps:**
- [x] `class BenchHistory extends History`, Konstruktor `(bench, sheet, sheetHistory, layout, grid)`. Überschreibt:
  - `begin()`: die echte History beginnt. Der Strich gilt der aktiven Ebene und dem aktuellen Frame des Blatts.
  - `set(x, y, c)`:
    - Mit Quelle: `sheetHistory.set(sx, sy, c)`, dann alle Positionen aus `sameSource` im Werkbank-Cel auf `c`, `bench.touch`.
    - Ohne Quelle: nur das Werkbank-Cel schreiben.
    - Rückgabe wie bisher: `true`, wenn sich etwas geändert hat.
  - `unset(x, y)`: mit Quelle `sheetHistory.unset(sx, sy)` und die Spiegelpositionen aus dem Blatt neu lesen; ohne Quelle den Wert vom Strichbeginn wiederherstellen (eigene kleine Map).
  - `commit()`, `cancel()`, `dropLast()`, `undo()`, `redo()`, `canUndo`, `canRedo`, `strokeOpen`: delegieren an die echte History. Nach `cancel`, `dropLast`, `undo` und `redo` wird die Werkbank neu gefüllt (`refill()`).
  - Ebenen-, Frame- und Eigenschafts-Methoden werfen einen Fehler. Sie sind während der Werkbank gesperrt; ein versehentlicher Aufruf soll laut scheitern.
  - `refill()` öffentlich (ruft `fillBench`). `layout` lässt sich über `setLayout(layout)` tauschen (Nachbarn belegen).
- [x] Tests:
  - Strich über die Grenze zweier nicht benachbarter Quellen schreibt in beide Quellen, ein Undo-Schritt.
  - Wrap: ein Pixel erscheint in allen neun Plätzen.
  - `cancel` hinterlässt Blatt und Werkbank wie vorher.
  - Leerer Platz: kein Schreibzugriff im Blatt.
  - `floodFill(bench, benchHistory, …)` über einen leeren Platz und über eine angeschnittene Randkachel terminiert; im Blatt ändern sich nur Quellpixel.
  - `FreehandStroke` mit Pixel-Perfect über eine Platzgrenze ergibt dasselbe Muster wie direkt im Blatt.
  - `undo`/`redo` füllen die Werkbank neu; `dropLast` nach einem Strich.
  - Gesperrte Ebene: `bench.drawBlockReason()` meldet `locked`.
- [x] Mutationsprüfung von Hand: Spiegeln entfernen bzw. Schreiben ohne Quelle ins Blatt umleiten, dann muss je ein Test rot werden.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: 21 Tests in `benchHistory.test.ts`, alle grün (Klexel 667, gesamt 1622), Typprüfung fehlerfrei.
>
> Abweichungen vom Plan:
> - `commit()` füllt die Werkbank ebenfalls neu, nicht nur `cancel`/`dropLast`/`undo`/`redo`: So verschwindet Gemaltes auf leeren Plätzen sofort nach dem Strich und täuscht keinen gespeicherten Inhalt vor.
> - `set()` spiegelt nach jedem Schreibzugriff mit Quelle den **tatsächlichen Blatt-Wert**, auch ohne Änderung im Blatt. Anlass war die Mutationsprüfung: Ohne das liefen Blatt und Werkbank bei einem Fehler auseinander, und der Flood-Fill fand dasselbe Zielpixel endlos wieder; die Testsuite hing, statt rot zu werden. Ein eigener Test deckt diesen Fall jetzt ab (Blatt geändert ohne Neufüllen, Füllen terminiert).
> - `commitProps`/`cancelProps` werfen nicht, sondern delegieren: Der Undo-Button ruft `commitProps()` vor jedem Undo.
>
> Mutationsprüfung von Hand, je mit 60-s-Zeitlimit: zehn Mutationen, jede macht mindestens einen Test rot, keine hängt:
> - Spiegeln weg
> - Schreiben ohne Quelle ins Blatt
> - kein Neufüllen nach `commit`, `undo`, `redo`, `cancel` bzw. `dropLast`
> - `unset` ohne Spiegeln
> - lokale Startwerte weg
> - falsche Ebene gespiegelt
>
> Für die letzte Mutation musste ich den Ebenen-Test um eine Prüfung während des Strichs ergänzen.

### Task 3: Werkbank-Modus im Hauptbild

**Files:**
- Modify: `packages/klexel/src/klexel.ts`
- Modify: `packages/klexel/src/render/Viewport.ts`
- Create: `packages/klexel/src/ui/benchBar.ts`
- Modify: `packages/klexel/src/style.css`
- Modify: `packages/klexel/src/ui/icons.ts`
- Modify: `packages/klexel/src/ui/selectionBar.ts`

**Steps:**
- [x] **Durchsicht aller `doc`-Verwendungen in `klexel.ts`** (zurzeit 48 Zeilen mit `doc`). Jede wird einer von zwei Gruppen zugeordnet:
  - **Bearbeiten:** bleibt `doc`, folgt also dem Umbinden.
  - **Blatt:** wird zu `sheet`. Dazu gehören `snapshot`, `thumbnail`, `flushSave`, Export, Teilen, `keepTileGrid`, die Ebenen- und Frames-Panels, der Kachel-Raster-Dialog und `refresh` für den `#tiles`-Button.

  Das Ergebnis kommt als Kommentar-Liste in den Commit-Text.
- [x] Zustand `bench: { layout; benchDoc; benchHistory; saved: { doc; history; view } } | null`.
  - `openBench(layout)`:
    - Auswahl absetzen und aufheben, Stempeln beenden, zum letzten Malwerkzeug wechseln, falls das Auswahlwerkzeug aktiv ist.
    - Werkbank-Dokument mit `benchSize` erzeugen und `fillBench` aufrufen. `tileGrid = { on: true, w, h, ox: 0, oy: 0, snap: 'off' }` zeichnet die Platzgrenzen.
    - `doc`/`history`/`view` umbinden, `view.fit()`, Präzisionscursor auf die Mitte.
  - `closeBench()`: laufenden Strich/Form verwerfen, zurückbinden, gespeicherte `view` wieder einsetzen (Zoom und Pan unverändert), `refresh()`.
- [x] Gesperrte Buttons laut Global Constraints. `refresh` setzt `disabled`, solange `bench` offen ist.
- [x] Viewport: optional `shade: Array<{ x; y; w; h }>`, halbtransparent über leeren Plätzen und Pixeln ohne Quelle (aus `bench.ts`: `emptyRects(layout, grid, width, height)`, mit Test).
- [x] `benchBar.ts`:
  - Leiste über der Zeichenfläche (wie die Auswahlleiste) mit **Wrap** | **Nachbarn** (nur bei 3×3), **Fertig**
  - Titel `Kachel (tx, ty)` bzw. `Naht (a) | (b)`
  - Esc schließt
- [x] Vorläufiger Einstieg: Der Button **Kachel…** in der Auswahlleiste (`selectedTile` ≠ `null`, Symbol in `icons.ts`) öffnet in diesem Task direkt die Wrap-Werkbank. Task 5 ersetzt das durch das Kachelmenü.
- [x] Prüfen im Browser (Playwright, Debug-Haken wie in Phase 3, danach entfernen):
  - 64×64, Raster 16, Kachel (1,1) gewählt, Kachel… → Wrap
  - Linie über die rechte Platzgrenze → Pixel erscheinen links in derselben Kachel im Blatt
  - Undo entfernt den Strich in Blatt und Werkbank
  - Fertig: Zoom/Pan wie vorher
  - Neuladen: Inhalt da, keine Werkbank
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: Tests grün (Klexel 673, gesamt 1628; 6 neue für `emptyRects`), Typprüfung fehlerfrei.
>
> Durchsicht der `doc`-Zeilen:
> - **Blatt** (`sheet`): Panels (Ebenen, Frames), `keepTileGrid`, `attach`, Kachel-Button in `refresh`, Kachel-Dialog und -Button, Export, Foto- und Konsolendialog, Teilen, `snapshot`, `thumbnail`.
> - **Bearbeiten** (`doc`): alles andere, also Zeichnen, Füllen, Pipette, Präzisionscursor, Onion, Lupe sowie Auswahl und Stempeln. Die letzten beiden sind in der Werkbank gesperrt und zeigen sonst auf das Blatt.
>
> Durchgang im Browser (Desktop 1000×800), 64×64, Raster 16, Punkt in Kachel (1,1):
> - Kachel per Tipp gewählt, Button **Kachel…** öffnet die Werkbank: 48×48, Titel „Kachel 1, 1", Werkzeug Stift. Alle neun Buttons und das Auswahlwerkzeug sind gesperrt.
> - Linie (28,20)→(35,20) über die rechte Platzgrenze: Im Blatt sind x 28–31 und x 16–19 in Zeile 20 gesetzt, also links in derselben Kachel. In der Werkbank erscheint die Linie in allen drei Spalten.
> - Undo entfernt sie aus Blatt und Werkbank, Redo stellt sie wieder her.
> - Esc schließt die Werkbank: `doc === sheet`, Zoom und Pan wie vorher, Buttons wieder frei.
> - Neuladen: Inhalt gleich, keine Werkbank.
>
> Hochformat (iPhone 13), 40×40, Kachel (0,0), Nachbarn: fünf leere Plätze abgedunkelt, die Leiste sitzt über den Werkzeugen.
>
> Abweichung: Der Umschalter **Wrap | Nachbarn** ist schon in diesem Task drin (`neighborLayout` lag aus Task 1 bereit). Task 4 ergänzt nur das Belegen der Plätze.

### Task 4: Mini-Blatt und Nachbarn belegen

**Files:**
- Create: `packages/klexel/src/ui/tilePickerDialog.ts`
- Modify: `packages/klexel/src/tiles/bench.ts`
- Modify: `packages/klexel/src/tiles/bench.test.ts`
- Modify: `packages/klexel/src/klexel.ts`
- Modify: `packages/klexel/src/ui/benchBar.ts`
- Modify: `packages/klexel/src/style.css`

**Steps:**
- [x] Reine Funktion `pickerTile(grid, width, height, scale, px, py)` → `TileRef | null` (Tipp-Koordinate im Mini-Blatt → Kachel; außerhalb des Bildes `null`), mit Tests.
- [x] `createTilePickerDialog()`:
  - Modaler Dialog mit Canvas: Gesamtbild des Blatts (aktueller Frame), skaliert auf die größte ganze Zahl, die in den Dialog passt (mindestens 1), mit Kachel-Raster.
  - `open({ title, allowClear }): Promise<TileRef | 'clear' | null>`. Tipp auf eine Kachel wählt sie; Buttons „Platz leeren" (wenn erlaubt) und „Abbrechen".
- [x] Nachbarn-Modus: In der Werkbank-Leiste schaltet **Nachbarn** auf `neighborLayout` um, Wrap zurück auf `wrapLayout`.
  - Zusätzlich ein Umschalter **Plätze**: Solange er aktiv ist, öffnet ein Tipp auf einen Platz das Mini-Blatt, statt zu malen. Die Mitte ist nicht umbelegbar.
  - Danach `setLayout` + `refill`.
- [x] Prüfen im Browser: Nachbarn → Platz rechts mit einer entfernten Kachel belegen → Strich über die Grenze Mitte|rechts → beide Quellkacheln im Blatt geändert, ein Undo-Schritt.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: Tests grün (Klexel 679, gesamt 1634; 6 neue für `pickerTile`, `pickerScale` und `slotAt`), Typprüfung fehlerfrei.
>
> Durchgang im Browser (Desktop 1000×800), 64×64, Raster 16, Punkte in (1,1) und (3,3), Werkbank auf (1,1):
> - **Plätze** ist nur bei Nachbarn sichtbar.
> - Tipp auf die Mitte zeigt den Hinweis „Die Mitte ist die bearbeitete Kachel", kein Dialog.
> - Tipp auf den rechten Platz öffnet das Mini-Blatt; die aktuelle Belegung (2,1) ist markiert.
> - Kachel (3,3) gewählt: Platz rechts = (3,3). „Platz leeren" für links unten: Platz leer und abgedunkelt.
> - Esc im Mini-Blatt schließt nur den Dialog; Werkbank und Belegung bleiben.
> - Linie über die Grenze Mitte|rechts: Im Blatt sind x 28–31/Zeile 20 in (1,1) und x 48–51/Zeile 52 in (3,3) gesetzt. Undo nimmt beides in einem Schritt zurück.
> - Zurück zu Wrap: neun Mal (1,1), Plätze aus.
>
> Fehler beim Durchgang gefunden und behoben: Ein schnell erneut geöffnetes Mini-Blatt ging manchmal sofort wieder zu.
> - Ursache: Das `close`-Ereignis des vorigen Schließens kommt asynchron, im Protokoll 8–13 ms nach dem Schließen. Das erneute Öffnen kam 3–15 ms danach, und der Handler hielt das alte Ereignis für ein Esc beim neuen Öffnen.
> - Behebung: Der Handler beachtet `close` nur, wenn der Dialog wirklich geschlossen ist.
> - Gegenprobe: Mit dem alten Handler scheiterte 1 von 6 Läufen, mit dem neuen bestanden 6 von 6.
> - Zusätzlich gegen Durchklicken: Der Tipp auf einen Platz öffnet das Mini-Blatt erst beim Loslassen (unter der Tipp-Schwelle), und im Mini-Blatt zählt nur ein Klick, der dort auch begonnen hat. Ein zweiter Finger bricht den Tipp ab, Zoomen bleibt möglich.
>
> Hinweis zum Testen: Der Vite-Dev-Server hat Dateiänderungen zeitweise nicht bemerkt. Für verlässliche Läufe nach Änderungen den Server neu starten (`--force`).

### Task 5: Kachelmenü, Wrap-Vorschau und Naht-Werkbank

**Files:**
- Create: `packages/klexel/src/ui/tileMenu.ts`
- Create: `packages/klexel/src/ui/wrapPreview.ts`
- Modify: `packages/klexel/src/tiles/bench.ts`
- Modify: `packages/klexel/src/tiles/bench.test.ts`
- Modify: `packages/klexel/src/klexel.ts`
- Modify: `packages/klexel/src/ui/selectionBar.ts`
- Modify: `packages/klexel/src/style.css`

**Steps:**
- [x] `tileMenu.ts`: Aktionsliste als modaler Dialog (wie die übrigen Dialoge) mit dem Titel `Kachel (tx, ty)` und den Einträgen:
  - **Werkbank öffnen**: nur, wenn `benchFits` für 3×3. Sonst ausgegraut, mit Hinweis „zu wenig Platz".
  - **Wrap-Vorschau**
  - **Naht rechts mit …**
  - **Naht unten mit …**
  - **Abbrechen**
- [x] Wrap-Vorschau (`wrapPreview.ts`): Dialog mit Canvas, zeigt die Kachel 3×3 (Gesamtbild, `fillBench` auf ein temporäres Dokument). Skaliert auf die größte ganze Zahl, die passt, mindestens 1. Nur ansehen, „Schließen".
- [x] „Naht … mit …": Mini-Blatt (ohne „Platz leeren"), dann `openBench(seamLayout(t, partner, dir))`. Die Werkbank-Leiste zeigt dabei kein Wrap/Nachbarn.
- [x] Einstiege:
  - **Langes Drücken (500 ms)** im Auswahlwerkzeug mit Rechteckform bei Kachel-Raster:
    - Die Geste ist noch `pending` (unter der Tipp-Schwelle), auf einer Kachel innerhalb des Bildes.
    - Sie wählt die Kachel (wie ein Tipp, auch eine leere) und öffnet das Menü.
    - Das anschließende Loslassen tut nichts mehr.
    - Bewegung über die Schwelle oder ein zweiter Finger bricht den Timer ab.
  - **Rechtsklick** (`contextmenu`) auf der Zeichenfläche unter denselben Bedingungen.
  - **Button Kachel…** in der Auswahlleiste öffnet nun das Menü.
- [x] Gerät mit wenig Platz simulieren (Playwright-Fenster 360×640 mit 64er-Kacheln): „Werkbank öffnen" ausgegraut, Wrap-Vorschau und Naht-Werkbank gehen.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: Tests grün (Klexel 684, gesamt 1639; 5 neue für `tileUnder` und `tileSelectRect`), Typprüfung fehlerfrei.
>
> Durchgang im Browser (Desktop 1000×800), 64×64, Raster 16, Punkte in (1,1) und (3,3):
> - **Langes Drücken:**
>   - 300 ms Halten bleibt ein Tipp (leere Kachel → Auswahl aufgehoben, kein Menü).
>   - 700 ms Halten auf der leeren Kachel (2,0) wählt sie trotzdem (32,0,16×16) und öffnet „Kachel 2, 0". **Werkbank öffnen** ist frei.
>   - Esc schließt das Menü, der Button **Kachel…** ist sichtbar.
>   - Normaler Tipp und Rechteck-Aufziehen öffnen kein Menü.
> - **Rechtsklick** auf (1,1) wählt die Kachel und öffnet das Menü.
> - **Wrap-Vorschau** zeigt 480×480 (3×3, Skala 10) ohne Rasterlinien.
> - **Button Kachel…** → **Naht rechts mit …**:
>   - Das Mini-Blatt kommt ohne „Platz leeren"; Kachel (3,3) wählen.
>   - Naht-Werkbank 32×16, Titel „Naht 1, 1 | 3, 3", ohne Wrap/Nachbarn/Plätze.
>   - Linie über die Naht schreibt in (1,1) und (3,3), Undo nimmt sie zurück.
>
> Kleiner Bildschirm (360×640, Touch), 128×128 mit 64er-Kacheln:
> - Touch über CDP: 300 ms kein Menü, 800 ms genau ein Menü (kein doppeltes Öffnen durch `contextmenu`).
> - **Werkbank öffnen** ausgegraut mit „zu wenig Platz".
> - **Naht unten mit …** öffnet die Naht-Werkbank 64×128 bei Zoom 1.
>
> Phase-3-Durchgang (`e2e3`) wiederholt: unverändert.
>
> Umsetzungsdetails:
> - Die rechte Maustaste im Auswahlwerkzeug löst keinen Tipp und kein Aufziehen mehr aus; sie gehört dem Kontextmenü.
> - `contextmenu` öffnet das Menü nur nach einer Maus-Eingabe. Bei Berührung übernimmt das lange Drücken, damit Android es nicht doppelt öffnet.
> - Kachelmenü und Mini-Blatt beachten wie in Task 4 nur `close`-Ereignisse bei wirklich geschlossenem Dialog.
>
> Beobachtung für den Gerätetest: Bei 360×640 ist die Zeichenfläche im Hochformat nur etwa 128 px hoch. Die Naht-Werkbank passt gerade so; mit ☰ (Leisten einklappen) wird es bequemer.

### Task 6: Abschluss

- [x] Alle Tests und Typprüfung; Durchgang im Browser nur über die Oberfläche:
  - 128×64, Raster 16
  - Kachel per Tipp wählen → Kachel… → Werkbank öffnen → Wrap → Strich über den Rand
  - Nachbarn → Platz belegen → Strich über die Naht
  - Fertig
  - Langes Drücken auf eine andere Kachel → Naht rechts mit … → Strich
  - Undo/Redo
  - Neuladen
- [x] Spec: Phase 4 als umgesetzt markieren und die Abweichung „Hauptbild statt Overlay" eintragen. Plan: Ergebnis notieren.
- [x] Offen halten: Gerätetest (langes Drücken auf der Zeichenfläche unter iOS Safari, Platzbedarf im Querformat).

> Ergebnis 2026-12-03: Tests aller Pakete grün (Klexel 684, gesamt 1639), Typprüfung fehlerfrei.
>
> Durchgang im Browser (Desktop 1000×800) über die Oberfläche; der Debug-Haken diente nur zum Lesen von Ansicht und Pixeln, danach entfernt. 128×64, Raster 16, Punkte (24,24) und (88,40):
> - Kachel (1,1) per Tipp → Kachel… → Werkbank öffnen → Wrap. Linie (28,20)→(35,20) setzt in (1,1) x 28–31 und x 16–19 (Zeile 20).
> - Nachbarn → Plätze → rechter Platz mit (5,2) belegt. Linie über die Naht (Zeile 26) setzt (1,1) x 29–31/Zeile 26 und (5,2) x 80–82/Zeile 42.
> - Fertig.
> - Langes Drücken (700 ms) auf (6,0) → Menü „Kachel 6, 0“ → Naht rechts mit … → (2,3) → „Naht 6, 0 | 2, 3“. Linie über die Naht setzt (6,0) x 109–111/Zeile 8 und (2,3) x 32–34/Zeile 56.
> - Fertig. 3× Undo → nur noch die beiden Ausgangspunkte; 3× Redo → Stand wie vorher.
> - Neuladen: Pixel gleich, keine Werkbank, Raster an.
>
> Offen (Gerätetest):
> - Langes Drücken auf der Zeichenfläche unter iOS Safari und Android (dort auch: kein doppeltes Menü durch das System-Kontextmenü).
> - Platzbedarf im Querformat und auf kleinen Telefonen (bei 360×640 im Hochformat ist die Fläche nur etwa 128 px hoch).

