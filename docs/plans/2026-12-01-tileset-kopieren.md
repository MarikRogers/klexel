# Tileset-Modus, Phase 3 (Kopieren von Einzelbereichen) Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for tracking. Arbeite die Tasks der Reihe nach ab; jeder Task endet grün (Tests + Typprüfung) und mit einem Commit.

**Goal:** Kacheln lassen sich per Tipp auswählen, ohne Loch duplizieren und per Tipp (versuchsweise auch per Ziehen) an andere Kacheln stempeln.

**Architecture:** Reine Funktionen in `packages/klexel/src/tiles/tileOps.ts` (leere Kachel, Tipp-Wirkung, Stempel-Ursprung). `SelectionSession` bekommt `duplicate()` und eine Stempel-Transaktion (`stampBegin`/`stampAt`/`stampEnd`/`stampCancel`). `klexel.ts` verdrahtet den Tipp im Auswahl-Werkzeug und eine eigene Stempel-Geste; `selectionBar.ts` erhält die Buttons **Duplizieren** und **Stempeln**.

**Tech Stack:** TypeScript, Vite, Vitest (Node, ohne DOM), keine neuen Abhängigkeiten.

**Spec:** `../specs/2026-12-01-tileset-modus-design.md`, Abschnitt 3. Baut auf Phase 1–2 auf (`2026-12-01-tileset-raster-einrasten.md`).

## Global Constraints

- **Tippen wählt Kachel** gilt nur bei Auswahlform **Rechteck** und `doc.tileGrid.on`; Lasso und Zauberstab behalten ihr bisheriges Tippverhalten. Ein Tipp ist eine Geste unter `TAP_THRESHOLD_PX` (`src/edit/gestures.ts`).
- **Leere Kachel:** keine Pixel mit Alpha > 0 in der **aktiven Ebene im aktuellen Frame**, geprüft über die ganze Kachel (auf das Bild beschnitten). Ein Tipp auf eine leere Kachel oder außerhalb des Bildes hebt im Modus „Neu" die Auswahl auf; bei „+" und „−" bewirkt er nichts.
- **Duplizieren:** Die Quelle bleibt unverändert. Nicht schwebend: hebt eine Kopie an. Schwebend: setzt ab (ein Undo-Schritt) und lässt eine Kopie an derselben Stelle schweben. Das Absetzen der Kopie ist ein weiterer Undo-Schritt.
- **Stempeln:**
  - Aktiv nur mit Inhalt in der Zwischenablage. Bei Raster an liegt die linke obere Ecke des Inhalts an der linken oberen Ecke der Kachel unter dem Finger; bei Raster aus liegt der Inhalt mittig unter dem Finger (`x − floor(w/2)`, `y − floor(h/2)`).
  - Die Maske der Zwischenablage gilt. Gesetzt wird wie beim Absetzen (`blendOver(base, px, 100)`), außerhalb des Bildes wird verworfen.
  - Ein Tipp ist ein Undo-Schritt. **Versuch:** Ziehen bei Raster an stempelt in jede neu berührte Kachel, der ganze Zug ist ein Undo-Schritt; bei Raster aus stempelt nur der Tipp. Der Versuch hängt an einer Konstante `STAMP_DRAG`, damit er sich nach dem Gerätetest mit einer Zeile abschalten lässt.
  - Ein zweiter Finger bricht den laufenden Stempelzug ab (`history.cancel`), danach gilt die Zwei-Finger-Geste.
- Gesperrte oder ausgeblendete Ebene: Hinweis „Ebene gesperrt" bzw. „Ebene ausgeblendet", keine Änderung (Duplizieren, Stempeln). Das Auswählen per Tipp bleibt erlaubt (wie das Aufziehen heute).
- Der Stempelmodus endet bei Werkzeugwechsel, bei Esc, bei erneutem Tipp auf den Umschalter und wenn die Zwischenablage leer ist. Solange er aktiv ist, gehören alle Ein-Finger-Gesten im Auswahl-Werkzeug dem Stempeln (kein Aufziehen, kein Verschieben, keine Griffe).
- Tests: `npm test` im Repo-Wurzelordner; Typprüfung `npm run typecheck`. Branch: `claude/gallant-hopper-37t4ea`.

## Review Focus

- Tipp im Auswahl-Werkzeug ohne Raster, mit Lasso und mit Zauberstab verhält sich exakt wie vorher. → Task 2.
- Leere-Kachel-Prüfung: angeschnittene Randkachel, Versatz, halbtransparente Pixel (Alpha 1 zählt als Inhalt), andere Ebenen zählen nicht. → Task 1.
- Duplizieren schwebend: genau zwei Undo-Schritte (Absetzen des Originals, Absetzen der Kopie); Undo während des Schwebens der Kopie bricht nur die Kopie ab. → Task 3.
- Stempelzug: kein Doppelstempeln derselben Kachel in einem Zug; Abbruch durch zweiten Finger hinterlässt nichts in Bild und History. → Task 5, Task 6.
- Stempeln über den Bildrand und mit Lasso-Maske. → Task 5.

---

### Task 1: Kachel-Hilfsfunktionen

**Files:**
- Create: `packages/klexel/src/tiles/tileOps.ts`
- Test: `packages/klexel/src/tiles/tileOps.test.ts`

**Produces:**
- `clipToImage(rect: Box, width: number, height: number): Box | null` (Schnitt mit dem Bild, null wenn leer)
- `tileIsEmpty(cel: Uint32Array | undefined, width: number, height: number, rect: Box): boolean` (fehlendes Cel gilt als leer)
- `type TileTap = { kind: 'select'; rect: { x0: number; y0: number; x1: number; y1: number } } | { kind: 'deselect' } | { kind: 'none' }`
- `tileTapAction(grid: TileGrid, x: number, y: number, mode: 'replace' | 'add' | 'subtract', cel: Uint32Array | undefined, width: number, height: number): TileTap`. Das Rechteck ist wie bei `Selection.rect` einschließlich und auf das Bild beschnitten.
- `stampOrigin(grid: TileGrid, x: number, y: number, w: number, h: number): { x: number; y: number }`
- `tileKey(grid: TileGrid, x: number, y: number): string` (für „neu berührte Kachel" im Stempelzug)

- [x] **Step 1: Tests schreiben.**
  - `tileIsEmpty`: leer, ein Pixel mit Alpha 1, Inhalt knapp außerhalb des Rechtecks, fehlendes Cel.
  - `tileTapAction`, Kachel mit Inhalt: „Neu", „+" und „−" liefern `select` mit dem Kachelrechteck.
  - `tileTapAction`, leere Kachel: „Neu" ergibt `deselect`, „+" und „−" ergeben `none`.
  - `tileTapAction`, außerhalb des Bildes: wie leer.
  - `tileTapAction`, Randkachel mit Versatz: Rechteck auf das Bild beschnitten; der Inhalt wird nur im sichtbaren Teil geprüft.
  - `stampOrigin` mit Raster (Kachelecke, auch mit Versatz und negativen Koordinaten) und ohne Raster (mittig, ungerade Größen).
  - `tileKey`: gleich innerhalb einer Kachel, verschieden zwischen Nachbarn.
- [x] **Step 2:** FAIL. **Step 3:** Implementieren (nutzt `tileAt`/`tileRect` aus `grid.ts`). **Step 4:** PASS + Typprüfung. **Step 5:** Commit: zuerst `docs: Plan für Tileset-Modus Phase 3`, dann `feat: Kachel-Hilfsfunktionen für Auswahl und Stempeln`.

### Task 2: Tippen wählt Kachel

**Files:**
- Modify: `packages/klexel/src/klexel.ts`. In `selectionUp`, Zweig `pending`: Ist `selShape === 'rect' && doc.tileGrid.on`, entscheidet `tileTapAction` statt `classifyGesture`. Bei `select` folgt `session.select(Selection.rect(...), selMode)`, bei `deselect` folgt `session.deselect()`, danach jeweils `scheduleSave()`.
- Prüfen: Ein Tipp auf einen Skalier-Griff bleibt ein Griff (der Griff hat Vorrang in `selectionDown`).

- [x] **Step 1:** Implementieren.
- [x] **Step 2:** Manuell prüfen (Browser, wie in Phase 1–2):
  - Tipp auf eine bemalte Kachel wählt sie.
  - „+" mit zwei weiteren Kacheln ergibt drei, auch nicht zusammenhängende.
  - „−" nimmt eine wieder heraus.
  - Tipp auf eine leere Kachel hebt die Auswahl auf.
  - Tipp außerhalb des Bildes hebt die Auswahl auf.
  - Raster aus: Tipp hebt die Auswahl wie bisher auf.
  - Lasso und Zauberstab verhalten sich unverändert.
  - Schwebende Auswahl: Ein Tipp setzt erst ab und wählt dann.
- [x] **Step 3:** Commit `feat: Tippen wählt im Kachel-Raster die ganze Kachel`.

> Umgesetzt: Vor der Prüfung wird eine schwebende Auswahl abgesetzt (sonst wäre ihre Quellkachel als Loch leer). Folge: Auch ein Tipp, der nichts bewirkt (+/− auf leere Kachel), setzt eine schwebende Auswahl ab.

### Task 3: Duplizieren in der Sitzung

**Files:**
- Modify: `packages/klexel/src/edit/SelectionSession.ts`. `duplicate(): LiftResult` mit `guard()` wie die übrigen Aktionen. Nicht schwebend: `lift` ohne `history.set(…, 0)`; dafür eine private Variante `liftPixels(clear: boolean)` herausziehen und `lift()` darauf aufbauen. Schwebend: `commit()`, dann `history.begin()` und eine Kopie des eben abgesetzten Inhalts an derselben Stelle schweben lassen (Maske und Pixel aus der Kopie vor dem Absetzen).
- Test: `packages/klexel/src/edit/sessionDuplicate.test.ts` (Muster: `sessionClip.test.ts`)

- [x] **Step 1: Tests schreiben.**
  - Nicht schwebend: Die Quelle bleibt unverändert, danach schwebt die Auswahl. Absetzen nach Verschieben ergibt Original und Kopie; das ist ein Undo-Schritt, Undo entfernt nur die Kopie.
  - Schwebend (nach Verschieben): Das Original wird abgesetzt, die Kopie schwebt an derselben Stelle. Erneutes Verschieben und Absetzen ergibt zwei Kopien. Insgesamt sind es zwei Undo-Schritte.
  - Undo während die Kopie schwebt, bricht nur die Kopie ab (`undoAction` → `cancel`), das abgesetzte Original bleibt.
  - Lasso-Maske bleibt erhalten.
  - Gesperrte oder ausgeblendete Ebene liefert `locked`/`hidden` ohne Änderung; ohne Auswahl kommt `none`.
- [x] **Step 2:** FAIL. **Step 3:** Implementieren. **Step 4:** PASS (auch alle bestehenden `session*.test.ts`) + Typprüfung. **Step 5:** Commit `feat: Auswahl duplizieren ohne Loch (Sitzung)`.

### Task 4: Duplizieren-Button und Kürzel

**Files:**
- Modify: `packages/klexel/src/ui/selectionBar.ts`. Button `data-act="duplicate"` mit eigenem Symbol `ICON.duplicateSel` und Titel „Duplizieren (Strg+D)", nach „Einfügen". Aktion `s => warn(s.duplicate())`; deaktiviert ohne Auswahl wie `copy`.
- Modify: `packages/klexel/src/ui/shortcuts.ts`. `SelectionShortcut` um `'duplicate'` erweitern (Strg/Cmd+D) und die Beschriftung ergänzen. In `klexel.ts` prüfen, dass das Kürzel den Browser-Standard (Lesezeichen) per `preventDefault` unterdrückt; der vorhandene Pfad über `selectionShortcutFor` macht das voraussichtlich schon.
- Test: `packages/klexel/src/ui/shortcuts.test.ts` (Strg+D, Cmd+D, Strg+Umschalt+D → null, D allein → null)

- [x] **Step 1:** Tests, **Step 2:** FAIL, **Step 3:** Implementieren, **Step 4:** PASS + Typprüfung.
- [x] **Step 5:** Manuell prüfen:
  - Kachel wählen, Duplizieren, an eine andere Kachel ziehen (Einrasten hart), Absetzen: Original und Kopie sind da.
  - Zweimal Duplizieren hintereinander ergibt drei Exemplare.
  - Die Auswahlleiste passt im Hochformat noch: Die Zeile scrollt, ✓ bleibt erreichbar.
- [x] **Step 6:** Commit `feat: Duplizieren-Button und Strg+D in der Auswahlleiste`.

> Umgesetzt mit eigenem Symbol (`ICON.duplicateSel`, Kopieren-Symbol mit Plus), weil `ICON.duplicate` dem Kopieren-Symbol der Leiste gleicht. Strg+D: Der vorhandene Tastaturpfad ruft `preventDefault` auf (im Browser geprüft, `defaultPrevented` = true).

### Task 5: Stempeln in der Sitzung

**Files:**
- Modify: `packages/klexel/src/edit/SelectionSession.ts`
  - `stampBegin(): LiftResult`: ohne Zwischenablage `none`; bei gesperrter oder ausgeblendeter Ebene `locked`/`hidden`. Setzt eine schwebende Auswahl ab und startet `history.begin()`.
  - `stampAt(x: number, y: number): void`: setzt die Zwischenablage mit linker oberer Ecke bei (x, y), mit Maske und Blending wie `commit`.
  - `stampEnd(): boolean`: ruft `history.commit()` auf und liefert, ob ein Schritt entstanden ist.
  - `stampCancel(): void`: ruft `history.cancel()` auf.
  - Die vorhandene Auswahlmaske bleibt beim Stempeln unverändert.
- Test: `packages/klexel/src/edit/sessionStamp.test.ts`

- [x] **Step 1: Tests schreiben.**
  - Ein Stempel ist ein Undo-Schritt. Drei `stampAt` in einer Transaktion sind ein Schritt, Undo entfernt alle drei.
  - Die Maske gilt (Lasso-Form, nur maskierte Pixel). Transparente Pixel der Zwischenablage überschreiben nichts (Blending).
  - Über den Bildrand wird abgeschnitten, ohne Fehler.
  - `stampCancel` hinterlässt keine Änderung und keinen Undo-Schritt.
  - Eine schwebende Auswahl wird vor dem Stempeln abgesetzt (eigener Schritt).
  - Ohne Zwischenablage kommt `none`; gesperrte oder ausgeblendete Ebene liefert `locked`/`hidden` ohne Änderung.
- [x] **Step 2:** FAIL. **Step 3:** Implementieren. **Step 4:** PASS + Typprüfung. **Step 5:** Commit `feat: Stempeln in der Sitzung`.

### Task 6: Stempelmodus (Umschalter und Geste)

**Files:**
- Modify: `packages/klexel/src/ui/selectionBar.ts`. Umschalter `data-stamp` mit eigenem Symbol (Stempel, neu in `ui/icons.ts`) und Titel „Stempeln". Er ist aktiv/hervorgehoben im Stempelmodus und deaktiviert ohne Zwischenablage. Neue Deps: `getStamping(): boolean`, `setStamping(on: boolean): void`.
- Modify: `packages/klexel/src/klexel.ts`
  - Zustand `stamping` und Konstante `STAMP_DRAG = true` (Versuch, siehe Spec).
  - Beim Einschalten erscheint der Hinweis „Stempeln: auf Kacheln tippen" bzw. ohne Raster „Stempeln: antippen, wo der Inhalt hin soll".
  - In `pointerdown` (Auswahl-Werkzeug, ein Finger, `stamping`): `stampBegin()`; bei Fehler kommt der Hinweis und nichts weiter. Dann `stampAt(stampOrigin(...))` und den Kachelschlüssel merken.
  - In `pointermove` bei `STAMP_DRAG && doc.tileGrid.on`: Bei neuem Kachelschlüssel `stampAt` aufrufen.
  - In `release`: `stampEnd()` und `scheduleSave()`.
  - Zweiter Finger und `pointercancel`: `stampCancel()`.
  - Der Stempelmodus endet bei Werkzeugwechsel (`selectTool`), Esc (`none`-Kürzel) und leerer Zwischenablage. Griffe und Rahmen werden im Stempelmodus nicht gezeichnet und nicht getroffen.

- [x] **Step 1:** Implementieren.
- [x] **Step 2:** Manuell prüfen:
  - Kachel kopieren, Stempeln an, drei Tipps auf verschiedene Kacheln: drei Kopien, kachelbündig. Dreimal Undo entfernt sie einzeln.
  - Ziehen über vier Kacheln: vier Kopien, ein Undo-Schritt.
  - Ein zweiter Finger während des Zugs bricht ab, ohne Rest.
  - Raster aus: mittig unter dem Finger, Ziehen stempelt nicht.
  - Gesperrte Ebene: Hinweis.
  - Esc und Werkzeugwechsel beenden den Modus.
  - Hochformat: Der Umschalter ist erreichbar.
- [x] **Step 3:** Commit `feat: Stempelmodus in der Auswahlleiste (Ziehen als Versuch)`.

> Umgesetzt. Zusätzlich beim Test gefunden und behoben: Ein schneller Wisch lieferte zu wenige Move-Events und übersprang Kacheln. Jetzt stempelt der Zug alle Kacheln entlang der Strecke zwischen zwei Events (`tilesAlong` in `tileOps.ts`, mit Tests).

### Task 7: Abschluss

- [x] Gesamter Testlauf und Typprüfung grün.
- [x] Durchgang im Browser mit 128×64 und 16er-Kacheln:
  - Kachel per Tipp wählen, duplizieren, an eine Zielkachel ziehen, absetzen.
  - Eine andere Kachel kopieren und per Zug in eine Reihe von vier Kacheln stempeln.
  - Undo bzw. Redo prüfen, speichern, neu laden.
- [x] In der Spec Phase 3 als umgesetzt markieren. Offen halten: Gerätetest „Stempeln durch Ziehen" (Entscheidung behalten/entfernen) und langes Drücken unter iOS Safari (aus Phase 1–2).

> Ergebnis 2026-12-01: Tests aller Pakete grün (Klexel 625, gesamt 1580), Typprüfung fehlerfrei. Durchgang im Browser (Desktop 1000×800) über die Oberfläche: 128×64, Raster 16 an, rote Kachel (0,0) und gelbe Kachel (1,0) → (0,0) per Tipp gewählt, dupliziert, nach (3,0) gezogen, abgesetzt → (1,0) kopiert, Stempeln an, Zug über Reihe 2 ergibt vier gelbe Kacheln → Esc → Undo entfernt den ganzen Zug, Redo stellt ihn wieder her → Neuladen: Inhalt und Raster unverändert. Offen: Gerätetest „Stempeln durch Ziehen" (behalten/entfernen über `STAMP_DRAG`) und langes Drücken unter iOS Safari.

> Gerätetest 2026-12-03 (vom Nutzer gemeldet): Stempeln durch Ziehen bewährt sich und bleibt (`STAMP_DRAG = true`); langes Drücken auf den Kacheln-Button funktioniert unter iOS Safari.
