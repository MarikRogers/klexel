# Tileset-Modus, Phase 1–2 (Kachel-Raster und Einrasten) Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for tracking. Arbeite die Tasks der Reihe nach ab; jeder Task endet grün (Tests + Typprüfung) und mit einem Commit.

**Goal:** Ein pro Projekt gespeichertes Kachel-Raster (Breite × Höhe, Versatz) wird über dem Bild gezeichnet. Auswahlen rasten beim Verschieben, beim Rechteck-Aufziehen und beim Skalieren über die Griffe an den Kachellinien ein (aus / magnetisch / hart).

**Architecture:** Neuer Ordner `packages/klexel/src/tiles/` mit reinen Funktionen (`grid.ts`: Typ, Prüfung, Kachel-Geometrie, sichtbare Linien; `snap.ts`: Einrasten für Verschieben, Rechteck, Griffe). `PixelDocument` bekommt `tileGrid` (wie `fps`/`onion`), `state.ts` speichert es optional. `Viewport` zeichnet die Linien. `klexel.ts` verdrahtet Button, Einstellungs-Popover und die Gesten.

**Tech Stack:** TypeScript, Vite, Vitest (Node, ohne DOM), keine neuen Abhängigkeiten.

**Spec:** `../specs/2026-12-01-tileset-modus-design.md` (Abschnitte 1 und 2)

## Global Constraints

- `TileGrid = { on: boolean; w: number; h: number; ox: number; oy: number; snap: 'off' | 'magnet' | 'hard' }`; `1 ≤ w, h ≤ MAX_SIZE`; `0 ≤ ox < w`, `0 ≤ oy < h`; Standard `{ on: false, w: 16, h: 16, ox: 0, oy: 0, snap: 'hard' }`.
- Linien auf `ox + k·w` und `oy + k·h` innerhalb `[0, width]` bzw. `[0, height]`. Sie werden nur gezeichnet, wenn `on` und `min(w, h) · zoom ≥ 4`.
- Einrasten nur bei `on && snap !== 'off'`. Magnetische Schwelle **10 Bildschirmpixel**, mindestens **2 Dokumentpixel** (in Dokumentpixeln `max(10 / zoom, 2)`).
- Verschieben rechnet immer aus der **ungerasteten Wunschposition** (Start + Fingerverschiebung), nie aus der gerasteten Zwischenposition (kein Drift, kein Kleben).
- Rastereinstellung ändern ist kein Undo-Schritt, wird aber gespeichert (`scheduleSave`).
- `SavedState` bleibt `version: 3`, `tileGrid` ist optional; fehlt es oder ist es ungültig → Standard (aus), die Datei lädt trotzdem.
- Tests: `npm test` im Repo-Wurzelordner; Typprüfung `npm run typecheck`. Branch: `claude/gallant-hopper-37t4ea`.

## Review Focus

- Negative Koordinaten (Auswahl teilweise links/oberhalb des Bildes) und Versatz beim harten Einrasten: richtige Kachellinie, kein Off-by-one. → Task 4.
- Viele kleine Fingerbewegungen bei „magnetisch": Die Auswahl klebt nicht dauerhaft an einer Linie und driftet nicht. → Task 4, Task 5.
- Skalieren mit Einrasten: Die Gegenseite bleibt fest, die Grenzen 1..128 gelten weiter, Ecke „hart" erzeugt kachelgenaue Größen. → Task 6.
- Alte Dateien und Dateien mit kaputtem `tileGrid` laden weiter. → Task 2.

---

### Task 1: Raster-Geometrie

**Files:**
- Create: `packages/klexel/src/tiles/grid.ts`
- Test: `packages/klexel/src/tiles/grid.test.ts`

**Produces:**
- `type SnapMode = 'off' | 'magnet' | 'hard'`, `interface TileGrid`, `DEFAULT_TILE_GRID`, `TILE_PRESETS = [8, 16, 32]`
- `parseTileGrid(raw: unknown): TileGrid | null` (prüft Typen und Grenzen, normalisiert den Versatz per Modulo)
- `tileAt(grid, x, y): { col: number; row: number }` (auch für negative Koordinaten korrekt, `Math.floor`)
- `tileRect(grid, col, row): Box` (Kachel in Dokumentpixeln, nicht beschnitten)
- `gridLines(grid, width, height): { xs: number[]; ys: number[] }`
- `gridVisible(grid, zoom): boolean`

- [x] **Step 1: Tests schreiben:**
  - `parseTileGrid` akzeptiert gültige Werte, lehnt `w = 0` und `w > MAX_SIZE` ab, lehnt einen unbekannten `snap` ab und normalisiert `ox = 18` bei `w = 16` zu `2`.
  - `tileAt` mit Versatz und negativen Koordinaten (`x = -1`, `ox = 0`, `w = 8` → `col = -1`).
  - `tileRect` ist die Umkehrung von `tileAt`.
  - `gridLines` enthält 0 bzw. die Bildkante, wenn sie auf einer Linie liegen, und nur Linien innerhalb des Bildes.
  - `gridVisible` bei `8 · zoom = 3` → false, bei `4` → true, bei `on = false` → false.
- [x] **Step 2:** `npx vitest run src/tiles/grid.test.ts` (in `packages/klexel`) → FAIL.
- [x] **Step 3:** Implementieren.
- [x] **Step 4:** Test → PASS, `npm run typecheck`.
- [x] **Step 5:** Commit: zuerst die Docs (`docs: Spec und Plan für den Tileset-Modus`), dann `feat: Geometrie für das Kachel-Raster`.

### Task 2: Speichern und Laden

**Files:**
- Modify: `packages/klexel/src/model/Document.ts` (`tileGrid: TileGrid = DEFAULT_TILE_GRID` als Kopie; `DocumentState.tileGrid?`; `restore` übernimmt es)
- Modify: `packages/klexel/src/storage/state.ts` (`SavedState.tileGrid?: TileGrid`; `serializeState` schreibt es; `parseState` liest es mit `parseTileGrid`, ungültig → Standard)
- Test: `packages/klexel/src/storage/state.test.ts`

- [x] **Step 1: Tests schreiben:**
  - Hin und zurück erhält das Raster.
  - Ein Zustand ohne `tileGrid` lädt mit Standard (aus).
  - Ein Zustand mit kaputtem `tileGrid` (`w: -3`) lädt trotzdem, mit Standard.
  - Version-2- und versionslose Zustände laden weiter mit Standard.
  - `changeKey` ändert sich, wenn sich nur `tileGrid` ändert (bestehender Test zu `changeKey` als Vorlage).
- [x] **Step 2:** FAIL. **Step 3:** Implementieren; prüfen, ob es weitere Stellen gibt, die Dokumente klonen oder neu anlegen (Größe ändern, Import, `klexelArea.ts`) und das Raster übernehmen sollen. Beim Ändern der Bildgröße bleibt das Raster erhalten. **Step 4:** PASS + Typprüfung. **Step 5:** Commit `feat: Kachel-Raster wird im Projekt gespeichert`.

### Task 3: Darstellung

**Files:**
- Modify: `packages/klexel/src/render/Viewport.ts` (`tileGrid: TileGrid | null`; zeichnen nach dem Pixelraster und vor der Pinselvorschau bzw. `drawOutline`; Farbe z. B. `rgba(90,200,255,0.55)`, 1 px, auf `.5` ausgerichtet wie das Pixelraster)
- ~~Modify: `packages/klexel/src/klexel.ts`~~ entfällt: Der `Viewport` liest `doc.tileGrid` direkt; er wird bei jedem Dokumentwechsel neu angelegt.

- [x] **Step 1:** Implementieren, `gridLines`/`gridVisible` aus Task 1 nutzen. Linien auf den sichtbaren Bereich der Fläche beschneiden (Clip wie beim Schachbrett).
- [x] **Step 2:** Manuell prüfen (`npm run dev`): 8er-Raster mit Versatz bei Zoom 1, 4 und 16; Bild, dessen Größe kein Vielfaches der Kachelgröße ist; das Pixelraster bleibt unabhängig ein- und ausschaltbar.
- [x] **Step 3:** Commit `feat: Kachel-Raster wird über dem Bild gezeichnet`.

### Task 4: Einrasten (reine Funktionen)

**Files:**
- Create: `packages/klexel/src/tiles/snap.ts`
- Test: `packages/klexel/src/tiles/snap.test.ts`

**Produces:**
- `snapMove(raw: Box, grid, zoom): { x: number; y: number }`: `raw` ist das ungerastete Rechteck an der Wunschposition.
  - hart: `x = ox + round((raw.x − ox) / w) · w`.
  - magnetisch: Pro Achse den kleinsten Abstand von linker bzw. rechter Kante zur nächsten Linie bestimmen. Liegt er bei ≤ `10 / zoom`, rastet die nähere Kante ein, sonst gilt `round(raw.x)`.
  - aus bzw. Raster aus: gerundete Rohposition.
- `snapRect(x0, y0, x1, y1, grid, zoom): { x0, y0, x1, y1 }` für das Rechteck-Aufziehen. Hart: Das Rechteck deckt alle berührten Kacheln ganz ab (Ausgabe im selben Format, das `rect`-Auswahl heute erwartet; vorher in `klexel.ts`/`Selection` nachsehen, ob `x1` inklusiv ist). Magnetisch: Jede Ecke rastet einzeln in der Nähe einer Linie ein.
- `snapResize(handle: HandleId, start: Box, box: Box, grid, zoom): Box` nimmt das Ergebnis von `resizeBox` und lässt die **bewegten** Kanten einrasten.
  - Balken: die bewegte Kante.
  - Ecke bei „hart": beide bewegten Kanten.
  - Ecke bei „magnetisch": die bewegte Kante, die näher an einer Linie liegt; die andere Achse proportional neu berechnet (umgesetzt so statt „führende Achse", siehe Spec).
  - Danach gelten wieder 1..`MAX_SIZE` und die feste Gegenseite.

- [x] **Step 1: Tests schreiben:**
  - `snapMove` hart mit und ohne Versatz, mit negativer Position und mit einer Auswahl, die größer als eine Kachel ist.
  - Magnetisch: Schwelle bei Zoom 1 (10 px) und bei Zoom 10 (1 px), knapp innerhalb und knapp außerhalb; die rechte Kante gewinnt, wenn sie näher ist.
  - „aus" und `on = false` liefern die Rohposition.
  - `snapRect` hart: Ziehen innerhalb einer Kachel ergibt genau diese Kachel; über zwei Kacheln ergibt beide; Ziehen nach links oben (vertauschte Ecken) funktioniert.
  - `snapResize`: Balken `e` rastet auf eine Kachellinie, die Gegenkante bleibt; Ecke `se` hart ergibt Breite und Höhe als Kachelvielfache; Ecke magnetisch hält das Seitenverhältnis; die Mindestgröße 1 und die Obergrenze 128 bleiben bestehen.
- [x] **Step 2:** FAIL. **Step 3:** Implementieren. **Step 4:** PASS + Typprüfung. **Step 5:** Commit `feat: Einrasten an Kachellinien (Geometrie)`.

### Task 5: Verschieben und Rechteck mit Einrasten

**Files:**
- Modify: `packages/klexel/src/klexel.ts` (`selGesture` `move`: statt `{ x, y }` zusätzlich die Startbox und den Startpunkt der Geste speichern: `{ kind: 'move'; startBox: Box; x0; y0 }`. In `selectionMove` die Wunschbox `startBox + (x − x0, y − y0)` mit ungerundeten Dokumentkoordinaten bilden. Diese kommen aus `view.toDoc`; prüfen, ob es ganze Zahlen liefert, und sonst eine ungerundete Variante ergänzen. Dann `snapMove` aufrufen und `session.moveBy(target − aktuell)`. Beim `rect`-Zweig die Vorschau und das Ergebnis durch `snapRect` schicken.)

- [x] **Step 1:** Implementieren; ohne Raster muss das Verhalten bitgenau gleich bleiben (bestehende Tests in `gestures.test.ts`/`sessionCore.test.ts` laufen unverändert).
- [x] **Step 2:** Manuell prüfen: 16er-Raster, Auswahl einer Kachel, Verschieben in den Modi hart, magnetisch und aus; langsames Ziehen über eine Linie bei „magnetisch" klebt nicht; Rechteck hart deckt Kacheln ab; gesperrte Ebene zeigt weiter den Hinweis.
- [x] **Step 3:** Commit `feat: Auswahl rastet beim Verschieben und Aufziehen ein`.

> Umgesetzt mit ganzzahligen Dokumentkoordinaten (Start-Box + Fingerweg aus `view.toDoc`); ohne Raster ist das identisch mit dem bisherigen Verhalten. Beobachtung beim Test: Bei hohem Zoom (z. B. 14) ist die magnetische Schwelle kleiner als ein Dokumentpixel, magnetisch wirkte dort wie „aus". Daraufhin vom Nutzer entschieden: Mindestschwelle 2 Dokumentpixel.

### Task 6: Skalieren mit Einrasten

**Files:**
- Modify: `packages/klexel/src/klexel.ts` (im `scale`-Zweig von `selectionMove`: `box = snapResize(g.handle, g.start, resizeBox(...), doc.tileGrid, view.zoom)`)

- [x] **Step 1:** Implementieren. Die Prüfung „Box unverändert → noch nicht anheben" muss auf der gerasteten Box laufen.
- [x] **Step 2:** Manuell prüfen: 8×8-Auswahl per Balken auf 16 bzw. 24 ziehen (hart); Ecke hart ergibt Kachelvielfache; magnetisch an der Ecke bleibt proportional; Größenanzeige stimmt; ein zweiter Finger bricht weiter sauber ab.
- [x] **Step 3:** Commit `feat: Skalieren rastet an Kachellinien ein`.

### Task 7: Bedienung (Button und Einstellungen)

**Files:**
- Modify: `packages/klexel/src/klexel.ts` (Button `#tiles` neben `#grid`, Symbol aus `ui/icons.ts` oder ein neues Symbol; Tippen schaltet `doc.tileGrid.on` um, langes Drücken bzw. das ⚙ öffnet das Popover)
- Create: `packages/klexel/src/ui/tileGridDialog.ts` (Vorgaben 8/16/32, Felder B × H, Versatz X/Y, Einrasten aus/magnetisch/hart; Änderungen wirken sofort, `scheduleSave`)
- Modify: `packages/klexel/src/style.css`

- [x] **Step 1:** Implementieren, die Eingaben über `parseTileGrid` prüfen; Touchflächen mindestens 44 px (Querformat 40) wie die übrigen Buttons.
- [x] **Step 2:** Manuell prüfen am Handy-Format (Hoch- und Querformat): Popover bleibt im Bildschirm; Wechsel des Dokuments zeigt dessen Raster; Neuladen erhält das Raster.
- [x] **Step 3:** `npm test`, `npm run typecheck`, Commit `feat: Kachel-Raster ein- und einstellbar`.

> Umgesetzt als modaler Dialog (wie die übrigen Klexel-Dialoge) statt Popover. Tippen schaltet um und zeigt einen Hinweis „lange drücken für Einstellungen"; langes Drücken (500 ms) oder Rechtsklick öffnet den Dialog. Eingabeprüfung `gridFromInputs` mit Tests.

### Task 8: Abschluss

- [x] Gesamter Testlauf und Typprüfung grün.
- [x] Manueller Durchgang mit einem 128×64-Tileset und 16er-Kacheln: Raster an, Kachel auswählen, an eine andere Stelle ziehen (hart), auf 32×16 skalieren, absetzen, speichern, neu laden.
- [x] Spec-Abschnitte 1–2 bei Abweichungen nachziehen.

> Ergebnis 2026-12-01: Tests aller Pakete grün (Klexel 589, gesamt 1544), Typprüfung fehlerfrei. Durchgang im Browser (Desktop 1000×800) nur über die Oberfläche: neues Projekt 128×64 → Raster per Tipp an (16×16, hart) → Kachel (0,0) gefüllt → kleines Rechteck aufgezogen (deckt die Kachel ab) → nach Kachel (2,1) gezogen → Balken e auf 32×16 → Absetzen → Inhalt 32×16 an (32,16), Quelle leer → Neuladen: Größe, Raster und Inhalt unverändert, Button aktiv. Nicht geprüft: echtes Handy (langes Drücken unter iOS Safari). Nachtrag 2026-12-03: langes Drücken unter iOS Safari vom Nutzer am Gerät bestätigt.

