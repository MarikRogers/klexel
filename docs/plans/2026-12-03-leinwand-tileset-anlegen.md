# Leinwandgröße ändern und Tileset anlegen – Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for tracking. Arbeite die Tasks der Reihe nach ab; jeder Task endet grün (Tests + Typprüfung) und mit einem Commit.

**Eingeschoben** vor Phase 5 des Tileset-Modus (`../specs/2026-12-01-tileset-modus-design.md`).

**Goal:** Der Dialog „Neu" kann zusätzlich zwei Dinge:
1. Die Leinwand des offenen Projekts vergrößern oder verkleinern und dabei den Inhalt behalten. Beim Verkleinern wird abgeschnitten.
2. Ein Bild direkt als Tileset anlegen, über Kachelgröße und Anzahl der Kacheln statt über die Gesamtgröße.

**Architecture:**
- **Reine Funktionen** in `packages/klexel/src/model/resize.ts`: Cel umkopieren mit Anker oben links, Eingaben prüfen.
- **History-Schritt `resize`:** Die History bekommt `resize(w, h)`. Der Schritt tauscht Größe und alle Cels des Dokuments aus und ist damit ein Undo-Schritt. `PixelDocument.width/height` werden dafür veränderbar, aber nur über `PixelDocument.resizeTo()`.
- **Neues Tileset-Projekt:** Klexel baut den fertigen Projektinhalt (Raster an) und übergibt ihn als `content` an `host.requestNewProject`. Die Hülle bleibt unverändert.

**Tech Stack:** TypeScript, Vite, Vitest (Node, ohne DOM), keine neuen Abhängigkeiten.

## Entscheidungen (vom Nutzer, 2026-12-03)

- **„Inhalt behalten" ändert das offene Projekt:** echte Leinwandgröße, alle Ebenen und Frames bleiben, **ein Undo-Schritt**. Ohne die Option legt „Neu" wie bisher ein zusätzliches, leeres Projekt an.
- **Anker oben links:** Abgeschnitten bzw. erweitert wird rechts und unten. So bleiben Kacheln auf ihren Rasterpositionen.
- **Tileset:** Kachel B × H (Vorgaben 8/16/32) und Anzahl Spalten × Zeilen. Die Gesamtgröße wird angezeigt und muss höchstens 128 × 128 sein. Danach ist das Kachel-Raster an (Versatz 0).

## Global Constraints

- **Dialog „Neu":**
  - Oben die Wahl **Neues Projekt** | **Leinwand ändern (Inhalt behalten)**.
  - Darunter entweder **Breite × Höhe** oder, mit **Als Tileset**, **Kachel B × H** und **Spalten × Zeilen**, jeweils mit angezeigter Gesamtgröße.
  - Ungültige Eingaben werden rot markiert, der Button ist dann gesperrt.
  - Bei „Leinwand ändern" sind die Felder mit der aktuellen Größe vorbelegt; bei aktivem Kachel-Raster mit Kachelgröße und `ceil(Größe / Kachel)`.
- **Leinwand ändern:**
  - Neue Cels in neuer Größe; Pixel `(x, y)` bleibt, wenn `x < w` und `y < h`. Neue Fläche ist transparent.
  - Fehlende Cels bleiben fehlend.
  - Speicherbudget (`fitsBudget`) wird vorher geprüft; bei Überschreitung gibt es einen Hinweis und keine Änderung.
  - Gleiche Größe: keine Änderung, kein Undo-Schritt.
- **Tileset bei „Leinwand ändern":** Das Raster wird auf Kachelgröße, Versatz 0 und an gesetzt. Rasteränderungen sind wie bisher **kein** Undo-Schritt; Undo stellt nur die Größe wieder her.
- **Vor dem Ändern:** Eine schwebende Auswahl wird abgesetzt, die Auswahl aufgehoben, Stempeln beendet. Bei Undo/Redo eines `resize` wird die Auswahl ebenfalls aufgehoben, weil ihre Maske die alte Größe hat.
- **Kein Weg rechnet mit einer veralteten Größe:** Viewport-Puffer, Präzisionscursor (auf das Bild begrenzen), Panels und Onion lesen die Größe bei Bedarf neu. Während der Werkbank ist „Neu" ohnehin gesperrt.
- Tests: `npm test` im Repo-Wurzelordner; Typprüfung `npm run typecheck`. Branch: `claude/gallant-hopper-37t4ea`.

## Review Focus

- Undo/Redo über einen `resize` hinweg: Pixel-Schritte **vor** dem Ändern lassen sich danach noch korrekt zurücknehmen (der `resize` liegt im Stapel dazwischen). → Task 2.
- Mehrere Ebenen und Frames, fehlende Cels, Composite-Cache nach dem Tausch. → Task 2.
- Keine veraltete Größe im Viewport (`ImageData`), in der Auswahl oder im Präzisionscursor nach Ändern, Undo und Redo. → Task 3.
- Neues Tileset-Projekt: Palette und Farbe wie bisher aus dem aktuellen Projekt, Raster an, Größe = Kachel × Anzahl. → Task 4.

---

### Task 1: Reine Funktionen

**Files:**
- Create: `packages/klexel/src/model/resize.ts`
- Test: `packages/klexel/src/model/resize.test.ts`

**Steps:**
- [x] Tests zuerst, dann umsetzen:
  - `resizeCel(cel, w0, h0, w1, h1): Uint32Array`: Anker oben links. Abschneiden und Erweitern in jeder Richtung, auch gemischt (breiter, aber niedriger).
  - `tilesetSize(tileW, tileH, cols, rows)` → `{ width, height } | null`. `null` bei ungültigen Zahlen oder einer Gesamtgröße über `MAX_IMAGE_SIZE`.
  - `newImageFromInputs(mode, v)`: prüft Textfelder wie `gridFromInputs` (nur ganze Zahlen, 1..128) und liefert `{ width, height, tile?: { w, h } } | null`.
  - `resizeDefaults(width, height, grid)`: Vorbelegung für „Leinwand ändern" (bei Raster an: Kachelgröße und `ceil(Größe / Kachel)`).
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: 17 Tests in `resize.test.ts`, alle grün (Klexel 701, gesamt 1656), Typprüfung fehlerfrei.
>
> Mutationsprüfung von Hand: sieben Mutationen, jede macht mindestens einen Test rot:
> - `resizeCel`: Breite nicht begrenzt, falsche Zielzeile, Längenprüfung weg
> - `tilesetSize`: Höhe nicht begrenzt
> - `newImageFromInputs`: Zahlenformat nicht geprüft, Bereich nicht geprüft
> - `resizeDefaults`: Anzahl nicht begrenzt
>
> Abweichung: Die Signatur ist `newImageFromInputs(tileset: boolean, v)` statt `(mode, v)`. `resizeDefaults` nimmt auch bei ausgeschaltetem Raster dessen zuletzt eingestellte Kachelgröße (Standard 16), nicht fest 16.

### Task 2: History-Schritt `resize`

**Files:**
- Modify: `packages/klexel/src/model/Document.ts`
- Modify: `packages/klexel/src/model/History.ts`
- Test: `packages/klexel/src/model/resize.test.ts` (oder `history.test.ts`)

**Steps:**
- [x] `PixelDocument`:
  - `width`/`height` nur noch privat schreibbar (öffentlich lesbar über Getter).
  - `resizeTo(w, h, cels: Map<layerId, Map<frameId, Uint32Array>>)` tauscht Größe und Cels und verwirft alle Composite-Caches.
  - Größenprüfung wie im Konstruktor.
- [x] `History.resize(w, h): boolean`:
  - Prüft das Budget, baut die neuen Cels mit `resizeCel` und legt einen Schritt `{ kind: 'resize', before, after }` ab (beide mit Größe und Cels).
  - `apply` tauscht in beide Richtungen.
  - Während eines offenen Strichs: `false`, keine Änderung.
- [x] Tests:
  - Ändern und Undo/Redo: Pixel, Größe und `getComposite` stimmen.
  - Pixel-Schritt vor dem Ändern: nach Undo des `resize` korrekt zurücknehmbar.
  - Pixel-Schritt nach dem Ändern: Undo/Redo in der neuen Größe.
  - Mehrere Ebenen und Frames, fehlende Cels bleiben fehlend.
  - Budget überschritten: `false`, Dokument unverändert.
  - Gleiche Größe: `false`, kein Schritt.
  - `dropLast` nach `resize`.
- [x] Mutationsprüfung von Hand: Cache nicht verworfen bzw. `before` nicht gesichert, dann muss je ein Test rot werden.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: 12 Tests in `historyResize.test.ts`, alle grün (Klexel 713, gesamt 1668), Typprüfung fehlerfrei.
>
> Mutationsprüfung von Hand: fünf Mutationen, jede macht mindestens einen Test rot:
> - Cache nicht verworfen (2 rot), `before` nicht gesichert (5 rot)
> - Cels in `resizeTo` nicht kopiert (1 rot; der Test dafür war zuerst wirkungslos, weil die Ebene kein Cel hatte, und wurde korrigiert)
> - Budgetprüfung weg, Gleiche-Größe-Prüfung weg (je 1 rot)
>
> Ergänzungen: `validSize()` in `Document.ts` (Konstruktor und `resizeTo` teilen die Prüfung); ungültige Größen liefern `false`. `BenchHistory.resize` wirft wie die Ebenen- und Frame-Methoden. Tests in eigener Datei statt in `resize.test.ts`.

### Task 3: Größenwechsel in Ansicht und App

**Files:**
- Modify: `packages/klexel/src/render/Viewport.ts`
- Modify: `packages/klexel/src/klexel.ts`
- Möglicherweise: `packages/klexel/src/ui/layersPanel.ts`, `packages/klexel/src/ui/framesPanel.ts`

**Steps:**
- [x] **Durchsicht** aller Stellen, die `width`/`height` eines Dokuments zwischenspeichern:
  - Viewport: Offscreen-Canvas und `ImageData`
  - Auswahl und Zwischenablage (die Zwischenablage hat ihre eigene Größe und darf bleiben)
  - Präzisionscursor, Lupe
  - Panel-Vorschaubilder

  Das Ergebnis kommt in den Commit-Text.
- [x] Viewport legt Puffer neu an, wenn die Dokumentgröße nicht mehr passt.
- [x] `klexel.ts`: Funktion `resizeCanvas(w, h, tile?)`:
  - absetzen, aufheben, Stempeln beenden
  - `history.resize`; bei `tile` das Raster setzen
  - Präzisionscursor begrenzen, `view.fit()`, Panels invalidieren, speichern
- [x] Undo/Redo: Hat sich die Größe geändert, Auswahl aufheben und `view.fit()`.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: Klexel 715 Tests (gesamt 1670), Typprüfung fehlerfrei.
>
> Durchsicht der Stellen mit gespeicherter Größe:
> - **Viewport:** Offscreen-Canvas, `ImageData` und Onion-Puffer → `ensureBuffers()` legt sie bei jedem `render()` neu an, wenn die Größe nicht passt. Onion-Daten einer alten Größe werden nicht gezeichnet.
> - **Auswahl:** Maske hat die alte Größe → wird verworfen. Die Zwischenablage hat eigene Größe und bleibt.
> - **Präzisionscursor:** wird ins Bild begrenzt. Lupe, `fingerToCell`, Panels und Export lesen die Größe jeweils neu; Panels werden invalidiert.
> - **Laufende Gesten** (Skalieren, Form, Stempelzug, Strich) werden vorher beendet bzw. verworfen.
>
> Abweichung/Ergänzung:
> - **Werkbank:** Liegt ein `resize` oben im Blatt-Stapel, halten Undo/Redo in der Werkbank davor an (Buttons gesperrt), sonst würde sich die Quellgröße unter der Werkbank ändern. Dafür `History.undoResizes/redoResizes`. 2 Tests, Mutationsprüfung: Wegnehmen der Prüfung macht je einen Test rot.
> - **`resizeCanvas`** gibt `'resized' | 'unchanged' | 'budget' | 'locked'` zurück. Gleiche Größe mit Kachel setzt nur das Raster.
> - **Vorläufig** hat der bisherige Dialog „Neu" ein Kontrollkästchen „Inhalt behalten", das `resizeCanvas` aufruft. Task 4 ersetzt den Dialog.
>
> Im Browser geprüft (Playwright): 64×64 mit Pixeln bei (2,2), (40,30), (60,60) und Auswahl → 48×40: (60,60) weg, Puffer 48×40, Auswahl aufgehoben, Cursor (63,63) → (47,39), neu eingepasst. Undo → 64×64 mit allen Pixeln, Redo → 48×40. Mit Kachel 16×16 → 64×48, Raster an. In der Werkbank ist Undo gesperrt, Strg+Z ändert nichts. Nach Neuladen 64×48 mit Raster. Keine Seitenfehler.

### Task 4: Dialog „Neu"

**Files:**
- Create: `packages/klexel/src/ui/newImageDialog.ts` (ersetzt das HTML von `#newDlg` in `klexel.ts`)
- Modify: `packages/klexel/src/klexel.ts`
- Modify: `packages/klexel/src/style.css`

**Steps:**
- [x] **Dialog:**
  - Modus-Umschalter, Felder je Modus, Kontrollkästchen **Als Tileset** mit Vorgaben 8/16/32
  - Anzeige der Gesamtgröße, rote Markierung bei ungültigen Werten
  - Button **Anlegen** bzw. **Ändern** (gesperrt bei ungültig)
- [x] **Neues Projekt:**
  - Ohne Tileset wie bisher `host.requestNewProject({ width, height })`.
  - Mit Tileset: `encodeKlexel` eines neuen Dokuments (Raster an, Kachelgröße) mit aktueller Palette und Farbe, übergeben als `content`.
- [x] **Leinwand ändern:** `resizeCanvas`. Beim Verkleinern zeigt der Dialog „Inhalt rechts/unten wird abgeschnitten" an.
- [x] Prüfen im Browser:
  - 64×64 mit Inhalt am Rand → Leinwand 48×40 → abgeschnitten, Undo → wieder 64×64 mit allem, Redo.
  - Leinwand 96×80 → erweitert, Inhalt an derselben Stelle.
  - Tileset 16×16 × 8×4 als neues Projekt → 128×64, Raster an, altes Projekt unverändert.
  - Neuladen.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: Klexel 720 Tests (gesamt 1675), Typprüfung fehlerfrei. Neu: `newImageHint()` in `resize.ts` (Hinweiszeile, 5 Tests).
>
> Verhalten des Dialogs:
> - Öffnet immer im Modus **Neues Projekt** mit den zuletzt dort eingegebenen Werten (Start 32 × 32, Tileset 16 × 16 × 4 × 4). **Leinwand ändern** startet bei der jetzigen Größe bzw. `resizeDefaults`.
> - Zahlenfelder sind Textfelder mit Zifferntastatur, damit auch „3.5" als ungültig rot markiert werden kann. Bei zu großem Tileset werden Spalten bzw. Zeilen rot.
> - **Gleiche Größe** ohne Tileset sperrt „Ändern"; mit Tileset wird nur das Raster gesetzt.
> - Enter im Feld löst den Button aus, nicht „Abbrechen"; gesperrt passiert nichts.
> - „Neu" tut während der Werkbank nichts (der Button ist dort ohnehin gesperrt).
>
> Im Browser geprüft (Playwright), alle Punkte aus der Liste oben:
> - 64×64 mit Pixeln bei (2,2), (47,39), (50,20), (60,60) → 48×40: (50,20) und (60,60) weg; Undo → alles da; Redo.
> - 96×80 per Enter: Inhalt an derselben Stelle. Tileset bei gleicher Größe: nur Raster 16×16 an.
> - Tileset 16×16 × 8×4 als neues Projekt → 128×64, Raster an, 16 Farben; im Speicher bleibt das alte Projekt 96×80 erhalten.
> - Neuladen: 128×64 mit Raster. Abbrechen ändert nichts. Hochformat 360×640: Dialog 322 px breit, kein waagrechtes Scrollen. Keine Seitenfehler.

### Task 5: Abschluss

- [x] Alle Tests und Typprüfung; Durchgang im Browser auch im Hochformat (Dialog passt auf 360 px Breite).
- [x] Spec des Tileset-Modus: Arbeitsschritt als eingeschoben und umgesetzt vermerken. Plan: Ergebnis notieren.

> Ergebnis 2026-12-03: alle Tests grün (Klexel 720, gesamt 1675), Typprüfung fehlerfrei.
>
> Durchgang im Browser mit Touch-Emulation (Playwright, Tippen statt Klicken), Hochformat 360×640 und Querformat 640×360: Dialog öffnen, „Leinwand ändern“, „Als Tileset“, 16×16 × 2×3 → 32×48 mit Raster, Undo → 32×32 (Raster bleibt an, wie festgelegt).
> - Hochformat: Dialog 322×508, ganz im Bild, kein Scrollen.
> - Querformat: zuerst musste man zum Button scrollen. Dort sind jetzt Abstände kleiner und die Erklärzeile ausgeblendet; danach 560×320 ohne Scrollen.
>
> Offen (nur auf echten Geräten prüfbar): Zifferntastatur und Tippen in die Textfelder unter iOS/Android.

## Ergebnis

Alle fünf Tasks umgesetzt am 2026-12-03 (Commits 409912a, f235e0d, 64c33fa, 09c5b11 und der Abschluss-Commit). Offen ist nur der Gerätetest des Dialogs.
