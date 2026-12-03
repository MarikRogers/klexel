# Tileset-Modus, Phase 5 (Übergang erzeugen) – Implementation Plan

> **For agentic workers:** Steps use checkbox (`- [ ]`) syntax for tracking. Arbeite die Tasks der Reihe nach ab; jeder Task endet grün (Tests + Typprüfung) und mit einem Commit.

**Goal:** In der Naht-Werkbank erzeugt Klexel auf Knopfdruck einen Übergang zwischen zwei Kacheln (z. B. Gras → Weg). Dabei gilt:
- Im Band entlang der Naht wird jedes Pixel entweder aus Kachel A oder aus Kachel B übernommen. **Neue Farben entstehen nicht.**
- Die Wahrscheinlichkeit für B steigt über das Band an.
- Das Muster ist wählbar: Bayer-Dithering, Rauschen oder Stufen.
- Vor dem Übernehmen gibt es eine Live-Vorschau; das Übernehmen ist ein Undo-Schritt.

**Architecture:**
- **Reine Funktion** `blendSeam` in `packages/klexel/src/tiles/blend.ts`: zwei Kachel-Pixelarrays rein, zwei neue raus.
- **Werkbank-Anbindung** in `tiles/blendBench.ts` (rein, testbar mit `BenchHistory`):
  - Kacheln A und B aus dem Werkbank-Dokument lesen.
  - Vorschau direkt in die Werkbank-Cels schreiben, **ohne History und ohne Blatt**. Abbrechen füllt die Werkbank neu (`refill`).
  - Übernehmen schreibt die geänderten Pixel über `BenchHistory` ins Blatt (ein Undo-Schritt).
- **UI:** eine Übergangs-Leiste (`ui/blendBar.ts`) an der Stelle der Werkbank-Leiste, dazu der Button „Übergang“ in der Werkbank-Leiste (nur Naht) und zwei Einträge im Kachelmenü.

**Tech Stack:** TypeScript, Vite, Vitest (Node, ohne DOM), keine neuen Abhängigkeiten.

**Spec:** `../specs/2026-12-01-tileset-modus-design.md`, Abschnitt 5. Baut auf Phase 4 (Werkbank) auf.

## Entscheidungen (vom Nutzer, 2026-12-03)

- **Einstieg:**
  - In der **Naht-Werkbank** gibt es in der Werkbank-Leiste den Button **Übergang**. Die Naht ist dort eindeutig: A links/oben, B rechts/unten.
  - Im **Kachelmenü** kommen dazu **„Übergang rechts mit …“** und **„Übergang unten mit …“**. Beide wählen den Partner im Mini-Blatt, öffnen die Naht-Werkbank und starten gleich den Übergang.
  - In der Nachbarn- und Wrap-Ansicht gibt es keinen Übergang (kein Antippen einzelner Nähte).
- **Seiten wählbar: A, B oder beide** (Vorgabe: beide). Mit „nur B“ wird B zur Übergangskachel und A bleibt unberührt, auch dort, wo A sonst im Tileset vorkommt.
- **Bedienung über eine Leiste über der Fläche**, nicht modal. Die Vorschau erscheint direkt in der Werkbank; Zoom und Verschieben gehen weiter.

## Global Constraints

- **Was wird bearbeitet:** wie in der Werkbank die **aktive Ebene im aktuellen Frame**. Bei gesperrter oder ausgeblendeter Ebene lässt sich der Übergang nicht starten; es erscheint der bekannte Hinweis.
- **Band und Wahrscheinlichkeit:**
  - **Achse:** `right` heißt A links, B rechts, die Naht ist senkrecht. `down` heißt A oben, B unten.
  - **Breite** `k` gilt je Seite. Bei „beide“ ist das Band `2k` Pixel breit, halb in A und halb in B. Bei nur einer Seite ist es `k` Pixel breit und liegt ganz in dieser Kachel.
  - **Wahrscheinlichkeit für B:** An Bandposition `t` (0 = äußerster Rand auf der A-Seite) ist sie `(t + 0.5) / Bandbreite`. Ein Pixel nimmt B, wenn diese Zahl größer ist als die Schwelle des Musters an dieser Stelle.
  - **Bereich von `k`:** 1 bis `floor(Kachelmaß quer zur Naht / 2)` bei „beide“, bis zum ganzen Kachelmaß bei einer Seite.
- **Woher die Farbe kommt:** Nimmt ein Pixel „B“, bekommt es den Wert von B **an derselben Kachelkoordinate**. Ist B selbst nahtlos, setzt sich so seine Textur über die Naht fort. Ebenso bekommt ein Pixel, das „A“ nimmt, den Wert von A an derselben Koordinate. Pixel außerhalb des Bands bleiben unverändert. Transparente Pixel werden wie jede Farbe übernommen.
- **Muster** (Schwelle je Pixel in `[0, 1)`, aus Kachelkoordinaten):
  - **Bayer 2×2** und **Bayer 4×4:** geordnet, ohne Seed.
  - **Rauschen:** pseudozufällig je Pixel aus `seed` und Koordinate.
  - **Stufen:** eine Schwelle je Zeile bzw. Spalte längs der Naht aus `seed`. Das ergibt eine gezackte, aber pro Zeile einzige Kante.
  - **Würfeln** erzeugt einen neuen Seed. Der Start-Seed ist zufällig, die Funktion selbst ist deterministisch.
- **Während des Übergangs** (Leiste offen):
  - Malen, Auswahl, Undo/Redo, Plätze und Modus der Werkbank sind gesperrt.
  - Zoom und Verschieben gehen.
  - **Esc** oder **Abbrechen** verwerfen die Vorschau, **Übernehmen** schreibt sie.
  - Das Blatt bleibt bis zum Übernehmen unverändert. Speichern und Autosave sehen die Vorschau also nie.
- **Übernehmen:**
  - Nur geänderte Pixel, über `BenchHistory`, als ein Undo-Schritt.
  - Pixel ohne Quelle, also außerhalb des Bildes bei angeschnittenen Randkacheln, gehen nicht ins Blatt.
  - Ist A dieselbe Kachel wie B, gilt wie beim Malen in der Werkbank: der zuletzt geschriebene Pixel gewinnt.
- Tests: `npm test` im Repo-Wurzelordner; Typprüfung `npm run typecheck`. Branch: `claude/gallant-hopper-37t4ea`.

## Review Focus

- `blendSeam`: nur Farben aus A und B an derselben Koordinate; Band genau so breit wie verlangt; Seiten „nur A“/„nur B“ lassen die andere Kachel bitgleich; `down` entspricht `right` mit vertauschten Achsen. → Task 1.
- Vorschau berührt weder Blatt noch History; Abbrechen hinterlässt nichts; Übernehmen ist genau ein Undo-Schritt und schreibt nur in die Quellen. → Task 2.
- Kein Weg, auf dem die Vorschau stehen bleibt: Werkbank schließen, Esc, Moduswechsel, Projektwechsel, Ebene sperren. → Task 3.

---

### Task 1: Reine Funktion `blendSeam`

**Files:**
- Create: `packages/klexel/src/tiles/blend.ts`
- Test: `packages/klexel/src/tiles/blend.test.ts`

**Steps:**
- [x] Tests zuerst, dann umsetzen:
  - `type BlendPattern = 'bayer2' | 'bayer4' | 'noise' | 'steps'`
  - `type BlendSides = 'both' | 'a' | 'b'`
  - `blendSeam(a, b, w, h, axis: 'right' | 'down', opts: { width, pattern, seed, sides }): { a: Uint32Array; b: Uint32Array }`. Die Eingaben bleiben unverändert, die Ausgabe sind Kopien.
  - `maxBlendWidth(w, h, axis, sides)`. Ein `width` außerhalb von 1..max wird begrenzt.
  - `patternThreshold(pattern, seed, along, across)`, exportiert für Tests.
- [x] Tests:
  - Jedes Ausgabepixel ist gleich `a[i]` oder `b[i]`. Außerhalb des Bands ist es unverändert.
  - Bandbreite: Bei `k = 1` ändern sich nur die zwei Spalten an der Naht. Beim Maximum ist mit „beide“ die ganze Breite betroffen, die äußersten Spalten bleiben aber fast unverändert (Wahrscheinlichkeit `0.5 / Bandbreite`).
  - Monoton: Der Anteil der B-Pixel je Bandspalte steigt (bei Bayer exakt, bei Rauschen im Mittel über eine große Kachel).
  - `sides: 'a'`: `b` bitgleich zum Eingang. `sides: 'b'`: `a` bitgleich.
  - Gleicher Seed → gleiches Ergebnis. Anderer Seed bei Rauschen → anderes Ergebnis. Bayer hängt nicht vom Seed ab.
  - Stufen: Je Zeile gibt es genau einen Wechsel von A nach B.
  - `down` ist dasselbe wie `right` auf transponierten Kacheln.
  - Nicht quadratische Kacheln, z. B. 8×12.
- [x] Mutationsprüfung von Hand: Wahrscheinlichkeit falsch herum, Band eine Spalte zu breit, Farbe von gespiegelter statt gleicher Koordinate. Jede muss mindestens einen Test rot machen.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: 16 Tests in `blend.test.ts`, alle grün (Klexel 736, gesamt 1691), Typprüfung fehlerfrei.
>
> Mutationsprüfung von Hand: sieben Mutationen, jede macht mindestens einen Test rot:
> - Wahrscheinlichkeit falsch herum (5 rot), Band eine Spalte zu breit (2), Farbe von gespiegelter Koordinate (1)
> - Stufen pro Pixel statt pro Zeile (2), Maximum bei einer Seite nur halbe Kachel (1), Seed ignoriert (1), keine Kopie (3)
>
> Abweichung: Bayer ist nicht „exakt monoton je Spalte“. Beim klassischen geordneten Dithering sieht jede Bandspalte nur 4 der 16 Schwellen (bei 2×2: 2 von 4). Der Anteil je Spalte weicht deshalb um bis zu 5/16 von der Wahrscheinlichkeit ab. Geprüft wird diese Grenze und dass die B-seitige Bandhälfte mehr B enthält als die A-seitige. Das echte Bayer-Muster bleibt, weil es so aussieht, wie man es erwartet.
>
> Festgelegt: Die Muster-Koordinaten sind die Position längs der Naht und die Position im Band. Damit entspricht `down` genau `right` auf transponierten Kacheln (getestet).

### Task 2: Anbindung an die Werkbank

**Files:**
- Create: `packages/klexel/src/tiles/blendBench.ts`
- Test: `packages/klexel/src/tiles/blendBench.test.ts`

**Steps:**
- [x] Tests zuerst, dann umsetzen:
  - `seamTiles(layout, grid, bench)`: Liest A und B aus der aktiven Ebene im aktuellen Frame des Werkbank-Dokuments, mit Achse. Nur für eine Naht-Belegung, sonst `null`.
  - `previewBlend(layout, grid, bench, result)`: schreibt das Ergebnis direkt in das Werkbank-Cel und ruft `touch`. Kein History-Zugriff.
  - `applyBlend(layout, grid, bench, benchHistory, result): boolean`: `begin`, dann `set` für jedes Pixel, das sich gegenüber dem **Blatt-Wert** unterscheidet, dann `commit`. Die Funktion liefert `false`, wenn nichts geändert wurde (kein Undo-Schritt).
- [x] Tests (mit echtem `History` + `BenchHistory`):
  - Vorschau: Blatt und `canUndo` bleiben unverändert. `refill` stellt die Werkbank wieder her.
  - Übernehmen: Beide Quellen im Blatt ändern sich, auch wenn sie nicht nebeneinanderliegen. Es ist ein Undo-Schritt, Undo stellt beides wieder her.
  - Nur B: Die Quelle A im Blatt bleibt bitgleich.
  - Angeschnittene Randkachel: Pixel außerhalb des Bildes landen nicht im Blatt, nichts wirft.
  - Nichts geändert (A und B gleich gefärbt) → `false`, kein Schritt.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: 9 Tests in `blendBench.test.ts`, alle grün (Klexel 745, gesamt 1700), Typprüfung fehlerfrei.
>
> Mutationsprüfung von Hand: vier Mutationen, jede macht mindestens einen Test rot:
> - zwei Undo-Schritte statt einem
> - A und B vertauscht
> - Achse `down` falsch erkannt
> - Vorschau ohne Verwerfen des Composite-Caches: Sie überlebte zuerst, weil die Tests nur die Ebene lasen. Ein Test für das angezeigte Gesamtbild ist ergänzt.
>
> Abweichungen und Befunde:
> - `applyBlend` braucht das Blatt als Parameter, für die Prüfung „Pixel hat eine Quelle“. Diese Prüfung ist streng genommen doppelt: `BenchHistory.commit` füllt die Werkbank ohnehin neu, Pixel ohne Quelle verschwinden also auch ohne sie. Sie bleibt, damit während des Schritts nichts Unnötiges in der Werkbank landet.
> - Ob sich etwas ändert, entscheidet die History des Blatts: `set` mit gleichem Wert zählt nicht, ein Übernehmen ohne Änderung ergibt also keinen Schritt.
> - **Naht mit sich selbst** (A = B): Jedes Ergebnis-Pixel ist `A[i]` oder `B[i]`, also gleich der Eingabe. Der Übergang bewirkt dort nichts. Das zeigt die UI in Task 3 als Hinweis an.
> - **Befund zu Bayer 2×2 bei kleiner Breite:** Bei Breite 2 nimmt die A-Seite kein einziges B-Pixel, die Mischung liegt ganz in B. Grund: Die Wahrscheinlichkeiten der A-Spalten (0,125 und 0,375) treffen die Schwellen 0,125/0,875 bzw. 0,625/0,375 nie strikt darüber. Rechnerisch korrekt, aber in der Werkbank-Prüfung (Task 3) anschauen; die Tests prüfen gegen das tatsächliche Ergebnis von `blendSeam`.

### Task 3: Übergangs-Leiste und Zustand in der App

**Files:**
- Create: `packages/klexel/src/ui/blendBar.ts`
- Modify: `packages/klexel/src/ui/benchBar.ts` (Button **Übergang**, nur bei Naht)
- Modify: `packages/klexel/src/klexel.ts`
- Modify: `packages/klexel/src/style.css`

**Steps:**
- [x] **Leiste** (`#blendbar`, ersetzt die Werkbank-Leiste, solange der Übergang läuft):
  - **Breite** mit − / Zahl / +.
  - **Muster:** Bayer 2×2, Bayer 4×4, Rauschen, Stufen.
  - **Würfeln:** nur bei Rauschen und Stufen.
  - **Seiten:** A, B, beide.
  - **Abbrechen** und **Übernehmen**.
  - Passt auf 360 px Breite. Bei Bedarf in zwei Zeilen; die Fläche verkleinert sich dann wie bei der Werkbank-Leiste.
- [x] **Zustand** `blend` in `klexel.ts` (`{ width, pattern, seed, sides, base }`, `base` = A und B beim Start):
  - Jede Änderung rechnet aus `base` neu und zeigt die Vorschau. Sie wird also nicht auf eine frühere Vorschau aufgesetzt.
  - Start nur bei Naht-Werkbank und zeichenbarer Ebene, sonst Hinweis.
  - Laufende Striche, Formen und den Präzisionscursor vorher abbrechen.
- [x] **Sperren während des Übergangs:** Zeichnen auf der Fläche (Pointer-Down malt nicht, Zwei-Finger-Zoom und Mitteltaste gehen), Undo/Redo, Werkzeugwechsel. Esc bricht ab.
- [x] **Aufräumen auf allen Wegen:** Werkbank schließen (Fertig, Esc), `attach` (Projektwechsel), Ebenen-/Frame-Wechsel sind in der Werkbank ohnehin gesperrt. Bei jedem dieser Wege wird die Vorschau verworfen (`refill`), bevor etwas anderes passiert.
- [x] Prüfen im Browser:
  - Naht Gras | Weg, Übergang mit Bayer 4×4, Breite 4, „beide“ → Vorschau, Blatt unverändert. Übernehmen → beide Quellen im Blatt geändert, ein Undo.
  - Nur B → A im Blatt unverändert.
  - Würfeln ändert das Rauschen. Abbrechen → Werkbank wie vorher.
  - Esc und „Fertig“ während der Vorschau hinterlassen nichts.
  - Gesperrte Ebene → Hinweis.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: Klexel 746 Tests (gesamt 1701), Typprüfung fehlerfrei.
>
> Im Browser geprüft (Playwright, 1000×800): Kacheln Gras (0,0) und Weg (2,1), Naht rechts über Rechtsklick → Mini-Blatt.
> - **Übergang:** Leiste statt Werkbank-Leiste, Vorschau Bayer 4×4 Breite 4. Das Blatt bleibt unverändert.
> - **Während der Vorschau:** Stift-Tipp und Strg+Z ändern nichts. Breite −/+, alle Muster und Würfeln ändern die Vorschau.
> - **Abbrechen und Esc** stellen die Werkbank bitgleich her.
> - **Übernehmen** mit „nur rechts“: Das Blatt ist geändert, Kachel A bitgleich, ein Undo stellt her, Redo ebenso.
> - **Schließen:** Esc, Esc schließt Vorschau und Werkbank ohne Spuren.
> - **Gesperrte Ebene** → Hinweis „Ebene gesperrt“. Naht unten → Seiten heißen „nur oben/unten“.
> - Keine Seitenfehler.
>
> Befunde und Korrekturen:
> - **Bayer 2×2 bei Breite 2 mischte nur auf der B-Seite** (Befund aus Task 2, im Bild sichtbar). Ursache: Die Muster-Koordinate quer zur Naht war die Position im Band. Jetzt ist es der **Abstand zur Naht** innerhalb der Kachel, und Rauschen hat je Seite einen eigenen Hash. Jede Spalte einer Bayer-Matrix ist unter `T → 1 − T` symmetrisch, deshalb mischen beide Seiten gleich stark. Neuer Test: B-Anteil in A = A-Anteil in B je Abstand, für 2×2 und 4×4 bei mehreren Breiten. Die Mutation „alte Koordinate“ macht ihn rot.
> - Ein erster Versuch mit zusätzlicher Spiegelung (`1 − T` auf der A-Seite) war überflüssig. Die Mutationsprüfung zeigte, dass er nichts ändert, deshalb wurde er wieder entfernt.
> - **Ansicht nach dem Umschalten der Leisten neu einpassen:** Im Querformat ist die Übergangs-Leiste 144 px breit, die Werkbank-Leiste 72 px. Ohne neues Einpassen war die Werkbank rechts abgeschnitten.
> - **Abweichung:** Werkzeugwechsel ist während der Vorschau nicht gesperrt. Er ist harmlos, weil ein Finger auf der Fläche dann nichts tut.
> - **Naht mit derselben Kachel:** Hinweis „ein Übergang ändert nichts“ statt Leiste.

### Task 4: Einstieg über das Kachelmenü

**Files:**
- Modify: `packages/klexel/src/ui/tileMenu.ts`
- Modify: `packages/klexel/src/klexel.ts`

**Steps:**
- [x] Neue Einträge **„Übergang rechts mit …“** und **„Übergang unten mit …“** (Ergebnis `'blendRight' | 'blendDown'`). Sie nutzen denselben Ablauf wie „Naht … mit …“ (Mini-Blatt für den Partner, dann Naht-Werkbank) und starten danach den Übergang.
- [x] Platz: Die Naht-Werkbank hat wie bisher keine Platzsperre. Prüfen, dass das Menü mit sechs Einträgen auf 360×640 und 640×360 passt (scrollbar, falls nicht).
- [x] Prüfen im Browser: Menü → Übergang rechts mit … → Partner wählen → Leiste offen, Vorschau sichtbar.
- [x] `npm test`, `npm run typecheck`, Commit.

> Ergebnis 2026-12-03: Im Browser mit Touch-Emulation geprüft (Playwright, Hochformat 360×640 und Querformat 640×360): langes Drücken auf Kachel (0,0) → Menü mit sechs Einträgen → „Übergang rechts mit …“ → Mini-Blatt „Übergang rechts: Kachel wählen“ → Naht-Werkbank mit laufender Vorschau, Blatt unverändert → Rauschen, Würfeln, Übernehmen → Blatt geändert → Undo stellt her.
> - **Menü:** Hochformat 300×419 ohne Scrollen. Im niedrigen Querformat zwei Spalten, 520×231 ohne Scrollen. Für noch kleinere Höhen ist das Menü scrollbar.
> - **Leiste im Hochformat:** zuerst dreizeilig, 180 px hoch; die Fläche war bei 360×640 dann leer. Jetzt zwei Zeilen (91 px): ohne Titel, Seiten kurz „links/beide/rechts“, Abbrechen ✕ und Übernehmen ✓ als Symbole. Die Werkbank ist ganz sichtbar, wenn auch klein.
>
> **Befund (Fehler aus Phase 4, eigener Commit):** Nach langem Drücken auf der Fläche liefert das Loslassen einen nachgereichten Klick an derselben Stelle. Dort lag dann ein Menüeintrag, der sofort ausgelöst wurde („Naht rechts mit …“), das Menü schien sich nur kurz zu öffnen. Nachgestellt mit Touch-Emulation in Chromium. Ob echte Geräte diesen Klick senden, ist offen (Gerätetest). Lösung wie beim Mini-Blatt: Ein Klick zählt nur, wenn sein Pointer im Menü gedrückt wurde; Tastatur-Klicks (`detail` 0) zählen immer.

### Task 5: Abschluss

- [x] Alle Tests und Typprüfung; Durchgang im Browser mit Touch-Emulation im Hoch- und Querformat (Leiste, Menü).
- [x] Spec: Phase 5 als umgesetzt vermerken, Abweichungen notieren. Plan: Ergebnis notieren.

> Ergebnis 2026-12-03: alle Tests grün (Klexel 746, gesamt 1701), Typprüfung fehlerfrei.
>
> Schlussprüfung im Browser (Playwright) auf dem finalen Stand:
> - **Maus, 1000×800:** der ganze Ablauf aus Task 3 (Vorschau, Sperren, alle Muster, Würfeln, Seiten, Abbrechen, Esc, Übernehmen, Undo/Redo, gesperrte Ebene, Naht unten).
> - **Touch, Hochformat 360×640 und Querformat 640×360:** Ablauf aus Task 4 (langes Drücken → Menü → Übergang rechts mit … → Übernehmen → Undo).
> - **Speichern:** Neuladen während der Vorschau, d. h. Speichern beim `pagehide` → das Blatt ist danach unverändert, die Werkbank zu. Nach Übernehmen und Neuladen ist der Übergang gespeichert.
> - Keine Seitenfehler.
>
> Nicht im Browser nachgestellt: Projektwechsel während der Vorschau. Er ist abgesichert, weil die Vorschau nur im Werkbank-Dokument steht und `attach` die Werkbank verwirft.
>
> Offen (nur auf echten Geräten prüfbar):
> - ob das Loslassen nach langem Drücken dort ebenfalls einen Klick sendet (jetzt abgefangen)
> - Bedienbarkeit der zweizeiligen Leiste auf kleinen Handys

## Ergebnis

Alle fünf Tasks umgesetzt am 2026-12-03. Commits:
- c1679ea Task 1
- d11e745 Task 2
- 27b66e6 und 073ea29 Task 3
- 85b740c Fix Kachelmenü
- 04bd55a Task 4
- Abschluss-Commit
