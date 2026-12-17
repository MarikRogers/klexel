import { PixelDocument, Color } from './model/Document';
import { History } from './model/History';
import { Viewport } from './render/Viewport';
import { onionFrames } from './render/onion';
import { linePoints } from './tools/line';
import { FreehandStroke } from './draw/freehand';
import { loadSettings, saveSettings, type PrecisionSettings } from './precision/settings';
import { createPrecisionBar } from './ui/precisionBar';
import { PrecisionSession } from './precision/PrecisionSession';
import { fingerToCell } from './precision/cursorMap';
import { loupeCells, loupeSide } from './precision/loupe';
import { createLoupe } from './ui/loupeView';
import { floodFill } from './tools/fill';
import { rectPoints, ellipsePoints } from './tools/shapes';
import { PICO8, toCss, toHex, fromHex } from './palette/palettes';
import { showToast } from './ui/toast';
import { ICON } from './ui/icons';
import { createLayersPanel } from './ui/layersPanel';
import { createFramesPanel } from './ui/framesPanel';
import { createSelectionBar } from './ui/selectionBar';
import { shortcutFor, selectionShortcutFor, isTypingTarget } from './ui/shortcuts';
import { createAboutDialog } from './ui/aboutDialog';
import { createNewImageDialog } from './ui/newImageDialog';
import { createTileGridDialog } from './ui/tileGridDialog';
import { createPhotoDialog } from './ui/photoDialog';
import { createConsoleImportDialog } from './ui/consoleImportDialog';
import { createShareDialog } from './ui/shareDialog';
import { createLinkOpenDialog } from './ui/linkOpenDialog';
import { readShareLink } from './share/link';
import { createLinkGate } from './share/linkGate';
import { Selection } from './model/Selection';
import { SelectionSession, undoAction, type Floating } from './edit/SelectionSession';
import { wandSelect } from './edit/wand';
import { exceedsTapThreshold, appendPathPoint, classifyGesture } from './edit/gestures';
import { handleLayout, hitHandle, type HandleGeom } from './edit/handles';
import { resizeBox, type Box, type HandleId } from './edit/resizeBox';
import { saveBlob } from './export/saveBlob';
import { exportPng, importPng } from './storage/storage';
import { encodeKlexel, decodeKlexel } from './storage/projectCodec';
import { thumbnailPixels, rgbaToPngDataUrl } from './storage/thumbnail';
import type { SavedState } from './storage/state';
import type { AreaHost, AreaHandle } from '@suite/shared';
import { isPaintTool, type PaintTool } from './tools/paintTools';
import { snapMove, snapRect, snapResize } from './tiles/snap';
import { tileTapAction, stampOrigin, tileKey, tilesAlong } from './tiles/tileOps';
import {
  wrapLayout, neighborLayout, seamLayout, benchSize, benchFits, selectedTile, emptyRects, slotAt, tileUnder, tileSelectRect,
  type BenchLayout, type TileRef,
} from './tiles/bench';
import { BenchHistory } from './tiles/benchHistory';
import type { TileGrid } from './tiles/grid';
import { selectionColors, recolorSelection } from './edit/recolor';
import { createBenchBar, type BenchMode } from './ui/benchBar';
import { createBlendBar } from './ui/blendBar';
import { blendSeam, maxBlendWidth, type BlendOptions } from './tiles/blend';
import { seamTiles, previewBlend, applyBlend, type SeamTiles } from './tiles/blendBench';
import { createTilePickerDialog } from './ui/tilePickerDialog';
import { createTileMenu } from './ui/tileMenu';
import { createWrapPreview } from './ui/wrapPreview';

type ToolName = 'select' | 'pen' | 'eraser' | 'fill' | 'picker' | 'line' | 'rect' | 'ellipse';
type ShapeTool = 'line' | 'rect' | 'ellipse';

/**
 * Hängt Klexel in root ein. Die IDs der Bedienelemente bleiben wie bisher (es gibt nur eine Instanz).
 * Gespeichert wird nicht hier: Änderungen werden über host.onChange() gemeldet, die Hülle holt sich snapshot().
 */
export function mountKlexel(root: HTMLElement, host: AreaHost): AreaHandle<SavedState> {
  const app = root;
  // Styles von Klexel gelten nur unterhalb dieser Klasse (style.css)
  app.classList.add('area-klexel');
  // Globale Listener (document/window): nur wirksam, solange der Bereich aktiv ist; destroy() meldet sie ab
  let active = true;
  const isActive = () => active && host.isActive();
  const removers: Array<() => void> = [];
  function listen<K extends keyof DocumentEventMap>(target: Document, type: K, fn: (e: DocumentEventMap[K]) => void): void;
  function listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (e: WindowEventMap[K]) => void): void;
  function listen(target: EventTarget, type: string, fn: (e: any) => void): void {
    const gated = (e: Event) => { if (isActive()) fn(e); };
    target.addEventListener(type, gated);
    removers.push(() => target.removeEventListener(type, gated));
  }
  app.innerHTML = `
    <div id="top">
      <div class="brand" id="brand" role="button" tabindex="0" aria-label="Über Klexel"><img src="./favicon.png" alt="" width="32" height="32" /><span>Klexel</span></div>
      <div class="row row-edit">
        <button id="undo" title="Rückgängig">↶</button>
        <button id="redo" title="Wiederholen">↷</button>
        <button id="grid" class="active" title="Raster">▦</button>
        <button id="tiles" title="Kachel-Raster (lange drücken: Einstellungen)" aria-label="Kachel-Raster">${ICON.tiles}</button>
        <button id="precision" title="Präzisionscursor">⌖</button>
        <button id="layersBtn" title="Ebenen">${ICON.layers}</button>
        <button id="framesBtn" title="Frames">${ICON.frames}</button>
      </div>
      <div class="row row-file">
        <button id="new" title="Neu">＋</button>
        <button id="import" title="PNG laden">⤒</button>
        <button id="photo" title="Foto laden">🖼</button>
        <button id="consoleImport" title="PICO-8 / Picotron laden">👾</button>
        <button id="share" title="Link teilen">🔗</button>
        <button id="export" title="PNG speichern">⤓</button>
      </div>
    </div>
    <div id="stage"><canvas></canvas><button id="toggle" title="Leisten ein-/ausblenden">☰</button></div>
    <div id="bottom">
      <div class="row" id="tools">
        <button data-tool="select" title="Auswahl">${ICON.select}</button>
        <button data-tool="pen" class="active" title="Stift">✎</button>
        <button data-tool="eraser" title="Radierer">${ICON.eraser}</button>
        <button data-tool="fill" title="Füllen">${ICON.fill}</button>
        <button data-tool="line" title="Linie">╱</button>
        <button data-tool="rect" title="Rechteck">▭</button>
        <button data-tool="ellipse" title="Ellipse">◯</button>
        <button id="fillMode" title="Umriss / gefüllt" hidden>▢</button>
        <label id="brushWrap" class="brush" title="Pinselgröße">Ø <input id="brushSize" type="range" min="1" max="16" value="1" /><output id="brushOut">1</output></label>
        <button data-tool="picker" title="Pipette">${ICON.picker}</button>
        <button id="custom" title="Eigene Farbe">🎨</button>
        <input id="colorInput" type="color" hidden />
      </div>
      <div class="selcolors" id="selColors" hidden><span class="selcolors-label">Auswahl</span><div class="swatches" id="selSwatches"></div></div>
      <div class="swatches" id="swatches"></div>
    </div>
    <input id="file" type="file" accept="image/png" hidden />
    <input id="photoFile" type="file" accept="image/*" hidden />
    <input id="consoleFile" type="file" accept=".p8,.gfx" hidden />`;

  const $ = <T extends HTMLElement>(id: string) => root.querySelector('#' + id) as T;
  const canvas = app.querySelector('canvas')!;

  let settings: PrecisionSettings = loadSettings();
  let doc = new PixelDocument(32, 32);
  let history = new History(doc);
  let view = new Viewport(canvas, doc);
  // Das Blatt (das gespeicherte Dokument). doc/history/view sind die Bearbeitungsziele: sonst das Blatt, bei
  // offener Werkbank das Werkbank-Dokument (siehe openBench). Speichern, Export, Teilen, Panels: immer sheet.
  let sheet = doc;
  const stroke = new FreehandStroke(() => history, () => settings.pixelPerfect, () => brushSize);
  let brushSize = 1;
  let palette: Color[] = [...PICO8];
  let color: Color = palette[8];
  let tool: ToolName = 'pen';
  // Ziel des automatischen Wechsels nach der Pipette
  let lastPaintTool: PaintTool = 'pen';
  const session = new SelectionSession(() => doc, () => history);
  let selMode: 'replace' | 'add' | 'subtract' = 'replace';
  let selShape: 'rect' | 'lasso' | 'wand' = 'rect';
  let wandAll = false;
  /** Kachel-Auswahl (Umschalter „Kachel“): Tipp wählt Kachel, Einrasten. Aus (Vorgabe): Teilbereiche pixelgenau frei. */
  let tileSelect = false;
  /** Raster für Aufziehen, Verschieben und Skalieren der Auswahl: ohne Kachel-Auswahl kein Einrasten */
  const selGrid = (): TileGrid => (tileSelect ? doc.tileGrid : { ...doc.tileGrid, snap: 'off' });
  /** Raster fürs Stempeln: ohne Kachel-Auswahl mittig unter den Finger, wie ohne Raster */
  const stampGrid = (): TileGrid => (tileSelect ? doc.tileGrid : { ...doc.tileGrid, on: false });
  /** Modus „Farben“: Farben der Auswahl als eigene Reihe; recolorFrom ist die angetippte Farbe, die ersetzt werden soll */
  let colorsMode = false;
  let recolorFrom: Color | null = null;

  // Schwebende Auswahl absetzen (ein Undo-Schritt) und speichern
  function settleSelection(): void {
    if (selGesture?.kind === 'scale') cancelSelGesture(); // laufendes Skalieren verwerfen, nicht absetzen
    if (!session.isFloating) return;
    session.commit(); scheduleSave();
  }

  // Präzisionscursor: Bedienlogik in PrecisionSession, die App liefert die Wirkungen
  const precision = new PrecisionSession({
    blocked: () => {
      const r = doc.drawBlockReason();
      if (r) showToast(r === 'locked' ? 'Ebene gesperrt' : 'Ebene ausgeblendet');
      return r !== null;
    },
    strokeBegin: () => { drawing = true; stroke.begin(); },
    strokePoint: (x, y) => stroke.point(x, y, paintColor()),
    strokeEnd: commit => { const pushed = endStroke(commit); if (commit) scheduleSave(); return pushed; },
    fill: (x, y) => { history.begin(); floodFill(doc, history, x, y, color); const pushed = history.commit(); scheduleSave(); return pushed; },
    pick: (x, y) => pickAt(x, y),
    afterPick: () => switchAfterPick(),
    shapePreview: (a, b) => { shapeStart = a; shapeEnd = b; updateShapePreview(); },
    shapeCommit: () => commitShape(),
    shapeCancel: () => cancelShape(),
    dropLast: () => { history.dropLast(); scheduleSave(); },
    getColor: () => color,
    setColor: c => { color = c; renderSwatches(); },
    say: text => showToast(text),
    changed: () => refresh(),
  }, (sx, sy) => fingerToCell(sx, sy, settings.hand, view, doc.width, doc.height));
  const precisionActive = () => settings.on && precision.active;
  const loupe = createLoupe($('stage'));

  const precisionBar = createPrecisionBar({
    getSettings: () => settings,
    update: patch => { settings = { ...settings, ...patch }; saveSettings(settings); },
    getTool: () => tool,
    isActive: precisionActive,
    getMode: () => precision.mode,
    setMode: m => precision.setMode(m),
  });

  const panel = createLayersPanel({
    getDoc: () => sheet,
    getHistory: () => history,
    onChange: () => { refresh(); scheduleSave(); },
    discardStroke: () => { settleSelection(); endStroke(false); cancelShape(); },
  });

  const framesPanel = createFramesPanel({
    getDoc: () => sheet,
    getHistory: () => history,
    onChange: () => { refresh(); scheduleSave(); },
    discardStroke: () => { settleSelection(); endStroke(false); cancelShape(); },
  });

  // ---- Stempeln: jeder Tipp setzt die Zwischenablage an die Kachel (ohne Raster mittig unter den Finger) ----
  /** Ziehen stempelt bei aktivem Raster in jede neu berührte Kachel (Gerätetest bestanden); false schaltet das ab. */
  const STAMP_DRAG = true;
  let stamping = false;
  /** Laufender Stempelzug: bereits gestempelte Kacheln */
  let stampStroke: { keys: Set<string>; x: number; y: number } | null = null;

  function setStamping(on: boolean): void {
    if (on && !session.clip) on = false;
    if (!on) cancelStampStroke();
    if (on === stamping) { refresh(); return; }
    stamping = on;
    if (on) {
      cancelSelGesture();
      showToast(stampGrid().on ? 'Stempeln: auf Kacheln tippen' : 'Stempeln: antippen, wo der Inhalt hin soll');
    }
    refresh();
  }

  function cancelStampStroke(): void {
    if (!stampStroke) return;
    session.stampCancel(); stampStroke = null;
  }

  function stampDown(x: number, y: number): void {
    const r = session.stampBegin();
    if (r === 'locked' || r === 'hidden') { showToast(r === 'locked' ? 'Ebene gesperrt' : 'Ebene ausgeblendet'); return; }
    if (r !== 'ok') { setStamping(false); return; }
    stampStroke = { keys: new Set([tileKey(stampGrid(), x, y)]), x, y };
    stampHere(x, y);
  }

  function stampHere(x: number, y: number): void {
    const clip = session.clip!;
    const o = stampOrigin(stampGrid(), x, y, clip.w, clip.h);
    session.stampAt(o.x, o.y);
  }

  function stampMove(x: number, y: number): void {
    const grid = stampGrid();
    if (!stampStroke || !STAMP_DRAG || !grid.on) return;
    // Alle Kacheln seit dem letzten Event, damit ein schneller Zug keine überspringt; jede Kachel nur einmal
    for (const [px, py] of tilesAlong(grid, stampStroke.x, stampStroke.y, x, y)) {
      const k = tileKey(grid, px, py);
      if (stampStroke.keys.has(k)) continue;
      stampStroke.keys.add(k);
      stampHere(px, py);
    }
    stampStroke.x = x; stampStroke.y = y;
  }

  function stampUp(): void {
    if (!stampStroke) return;
    stampStroke = null;
    if (session.stampEnd()) scheduleSave();
  }

  const selectionBar = createSelectionBar({
    getSession: () => session,
    getMode: () => selMode,
    setMode: m => { selMode = m; },
    getShape: () => selShape,
    setShape: sh => { selShape = sh; },
    getWandAll: () => wandAll,
    setWandAll: on => { wandAll = on; },
    getStamping: () => stamping,
    setStamping: on => setStamping(on),
    hasTile: () => selectionTile() !== null,
    openTile: () => openTileFromSelection(),
    hasGrid: () => sheet.tileGrid.on && !bench,
    getTileSelect: () => tileSelect,
    setTileSelect: on => {
      tileSelect = on; cancelSelGesture();
      showToast(on ? 'Kachel-Auswahl: Tippen wählt Kacheln, Einrasten am Raster' : 'Freie Auswahl: Teilbereiche pixelgenau');
      refresh();
    },
    getColors: () => colorsMode,
    setColors: on => {
      colorsMode = on; recolorFrom = null;
      if (on) showToast('Farbe der Auswahl antippen, dann die neue Farbe wählen');
      refresh();
    },
    getPasteCenter: () => {
      const r = canvas.getBoundingClientRect();
      const [x, y] = view.toDoc(r.width / 2, r.height / 2);
      return [Math.min(Math.max(x, 0), doc.width - 1), Math.min(Math.max(y, 0), doc.height - 1)];
    },
    onChange: () => { refresh(); scheduleSave(); },
  });

  /** Foto- und Konsolen-Import ersetzen das Bild im selben Projekt: das Kachel-Raster bleibt erhalten. */
  function keepTileGrid(newDoc: PixelDocument): void {
    newDoc.tileGrid = { ...sheet.tileGrid };
  }

  // ---- Kachel-Werkbank: im Hauptbild; doc/history/view zeigen solange auf das Werkbank-Dokument ----
  /** Während der Werkbank gesperrte Buttons (zusätzlich das Auswahlwerkzeug) */
  const BENCH_LOCKED = ['layersBtn', 'framesBtn', 'new', 'import', 'photo', 'consoleImport', 'share', 'export', 'tiles'];
  let bench: {
    hist: BenchHistory; grid: TileGrid; mode: BenchMode; tile: TileRef; partner: TileRef | null;
    /** Plätze belegen statt malen (nur Nachbarn) */
    assigning: boolean;
    sheetHistory: History; sheetView: Viewport; sheetCursor: [number, number]; resized: boolean;
    /** Übergang erzeugen: Vorschau läuft (nur Naht); base = A und B beim Start, jede Änderung rechnet daraus neu */
    blend: { opts: BlendOptions; base: SeamTiles } | null;
  } | null = null;

  const benchBar = createBenchBar({
    getTitle: () => {
      if (!bench) return '';
      const { tile: a, partner: b } = bench;
      return b ? `Naht ${a.tx}, ${a.ty} | ${b.tx}, ${b.ty}` : `Kachel ${a.tx}, ${a.ty}`;
    },
    getMode: () => bench?.mode ?? 'wrap',
    setMode: m => setBenchMode(m),
    getAssigning: () => bench?.assigning ?? false,
    setAssigning: on => { if (bench) { bench.assigning = on && bench.mode === 'neighbors'; refresh(); } },
    blend: () => startBlend(),
    close: () => closeBench(),
  });

  /** Kachel der aktuellen Auswahl (bei Kachel-Raster genau eine Kachel), sonst null */
  function selectionTile(): TileRef | null {
    if (!sheet.tileGrid.on || bench) return null;
    return selectedTile(sheet.tileGrid, session.selection?.bounds() ?? null, sheet.width, sheet.height);
  }

  function stageFits(layout: BenchLayout, minZoom: number): boolean {
    const r = canvas.getBoundingClientRect();
    return benchFits(layout, sheet.tileGrid, r.width, r.height, minZoom);
  }

  /** Button „Kachel…“ in der Auswahlleiste: Kachelmenü für die gewählte Kachel */
  function openTileFromSelection(): void {
    const t = selectionTile();
    if (t) void openTileMenu(t);
  }

  /** Kachel wählen wie ein Tipp, aber auch eine leere Kachel (Einstieg Kachelmenü) */
  function selectTileRef(t: TileRef): void {
    session.commit();
    const r = tileSelectRect(sheet.tileGrid, t, sheet.width, sheet.height);
    if (r) session.select(Selection.rect(sheet.width, sheet.height, r.x0, r.y0, r.x1, r.y1), 'replace');
    scheduleSave(); refresh();
  }

  const tileMenu = createTileMenu();
  const wrapPreview = createWrapPreview();

  /** Kachelmenü: Werkbank (nur wenn 3×3 bei Zoom 2 passt), Wrap-Vorschau, Naht bzw. Übergang rechts/unten mit einer Kachel aus dem Mini-Blatt */
  async function openTileMenu(t: TileRef): Promise<void> {
    if (bench || tileMenu.isOpen || !sheet.tileGrid.on) return;
    const s = sheet;
    const choice = await tileMenu.open({ title: `Kachel ${t.tx}, ${t.ty}`, benchFits: stageFits(wrapLayout(t), 2) });
    // Inzwischen anderes Blatt, Werkbank offen oder Raster aus: nichts tun
    const stale = () => sheet !== s || bench !== null || !sheet.tileGrid.on;
    if (!choice || stale()) return;
    if (choice === 'bench') { openBench(wrapLayout(t), 'wrap', t, null); return; }
    if (choice === 'wrap') { wrapPreview.open(sheet, sheet.tileGrid, t); return; }
    // Naht oder Übergang: Partner im Mini-Blatt wählen, Naht-Werkbank öffnen; beim Übergang gleich starten
    const blend = choice === 'blendRight' || choice === 'blendDown';
    const dir = choice === 'seamRight' || choice === 'blendRight' ? 'right' : 'down';
    const what = blend ? 'Übergang' : 'Naht';
    const partner = await tilePicker.open({
      doc: sheet, grid: sheet.tileGrid, allowClear: false, mark: null,
      title: `${what} ${dir === 'right' ? 'rechts' : 'unten'}: Kachel wählen`,
    });
    if (!partner || partner === 'clear' || stale()) return;
    openBench(seamLayout(t, partner, dir), 'seam', t, partner);
    if (blend) startBlend();
  }

  // Langes Drücken mit der Rechteck-Auswahl bei Kachel-Raster: Kachel wählen und Kachelmenü öffnen
  const LONG_PRESS_MS = 500;
  let longPressTimer = 0;
  function clearLongPress(): void { window.clearTimeout(longPressTimer); longPressTimer = 0; }
  function startLongPress(x: number, y: number): void {
    clearLongPress();
    const t = tileUnder(sheet.tileGrid, x, y, sheet.width, sheet.height);
    if (!t) return;
    longPressTimer = window.setTimeout(() => {
      longPressTimer = 0;
      if (selGesture?.kind !== 'pending') return; // schon Verschieben/Aufziehen geworden
      selGesture = null; view.selectionPreview = null; // das Loslassen tut danach nichts mehr
      selectTileRef(t);
      void openTileMenu(t);
    }, LONG_PRESS_MS);
  }

  function openBench(layout: BenchLayout, mode: BenchMode, tile: TileRef, partner: TileRef | null): void {
    if (bench || !sheet.tileGrid.on) return;
    setStamping(false);
    settleSelection();
    if (tool === 'select') selectTool(lastPaintTool); // hebt die Auswahl auf
    precision.cancel(); endStroke(false); cancelShape();
    panel.close(); framesPanel.close();
    const grid = { ...sheet.tileGrid };
    const size = benchSize(layout, grid);
    const benchDoc = new PixelDocument(size.width, size.height);
    // Platzgrenzen über das Kachel-Raster der Werkbank zeichnen
    benchDoc.tileGrid = { on: true, w: grid.w, h: grid.h, ox: 0, oy: 0, snap: 'off' };
    const hist = new BenchHistory(benchDoc, sheet, history, layout, grid);
    hist.refill();
    bench = { hist, grid, mode, tile, partner, assigning: false, sheetHistory: history, sheetView: view, sheetCursor: [precision.cursor[0], precision.cursor[1]], resized: false, blend: null };
    const showGrid = view.showGrid;
    doc = benchDoc; history = hist; view = new Viewport(canvas, benchDoc);
    view.showGrid = showGrid;
    precision.reset([Math.floor(size.width / 2), Math.floor(size.height / 2)]);
    view.fit(); refresh();
  }

  // ---- Übergang erzeugen (nur Naht-Werkbank): Vorschau nur in der Werkbank, Übernehmen = ein Undo-Schritt ----
  const blendBar = createBlendBar({
    get: () => {
      const bl = bench?.blend;
      if (!bl) return null;
      const { w, h, axis } = bl.base;
      return { ...bl.opts, axis, maxWidth: maxBlendWidth(w, h, axis, bl.opts.sides) };
    },
    setWidth: n => updateBlend({ width: n }),
    setPattern: p => updateBlend({ pattern: p }),
    setSides: sd => updateBlend({ sides: sd }),
    dice: () => updateBlend({ seed: newSeed() }),
    cancel: () => cancelBlend(),
    apply: () => applyBlendNow(),
  });
  const newSeed = () => (Math.random() * 0x7fffffff) | 0;

  function startBlend(): void {
    const b = bench;
    if (!b || b.mode !== 'seam' || b.blend || !b.partner) return;
    const reason = doc.drawBlockReason();
    if (reason) { showToast(reason === 'locked' ? 'Ebene gesperrt' : 'Ebene ausgeblendet'); return; }
    if (b.tile.tx === b.partner.tx && b.tile.ty === b.partner.ty) {
      showToast('Naht mit derselben Kachel: ein Übergang ändert nichts'); return;
    }
    precision.cancel(); endStroke(false); cancelShape(); history.commitProps();
    b.assigning = false;
    const base = seamTiles(b.hist.currentLayout, b.grid, doc);
    if (!base) return;
    const max = maxBlendWidth(base.w, base.h, base.axis, 'both');
    b.blend = { base, opts: { width: Math.max(1, Math.ceil(max / 2)), pattern: 'bayer4', seed: newSeed(), sides: 'both' } };
    updateBlend({});
    fitAfterBarChange();
  }

  /** Übergangs- und Werkbank-Leiste sind verschieden groß (im Querformat 144 bzw. 72 px breit): neu einpassen */
  function fitAfterBarChange(): void { view.fit(); refresh(); }

  /** Einstellung ändern und die Vorschau aus den Ausgangskacheln neu rechnen */
  function updateBlend(change: Partial<BlendOptions>): void {
    const b = bench, bl = b?.blend;
    if (!b || !bl) return;
    const o = { ...bl.opts, ...change };
    const { w, h, axis } = bl.base;
    o.width = Math.min(Math.max(1, o.width), maxBlendWidth(w, h, axis, o.sides));
    bl.opts = o;
    previewBlend(b.hist.currentLayout, b.grid, doc, blendSeam(bl.base.a, bl.base.b, w, h, axis, o));
    refresh();
  }

  /** Vorschau verwerfen (Werkbank neu aus dem Blatt füllen) */
  function cancelBlend(): void {
    const b = bench;
    if (!b?.blend) return;
    b.blend = null;
    b.hist.refill();
    fitAfterBarChange();
  }

  function applyBlendNow(): void {
    const b = bench, bl = b?.blend;
    if (!b || !bl) return;
    const { w, h, axis } = bl.base;
    const r = blendSeam(bl.base.a, bl.base.b, w, h, axis, bl.opts);
    b.blend = null;
    const pushed = applyBlend(b.hist.currentLayout, b.grid, sheet, b.hist, r); // füllt die Werkbank danach neu
    if (!pushed) { b.hist.refill(); showToast('Keine Änderung'); }
    fitAfterBarChange(); scheduleSave();
  }

  function closeBench(): void {
    const b = bench;
    if (!b) return;
    if (b.blend) { b.blend = null; b.hist.refill(); } // Vorschau nie stehen lassen
    precision.cancel(); endStroke(false); cancelShape();
    b.sheetView.showGrid = view.showGrid;
    bench = null;
    doc = sheet; history = b.sheetHistory; view = b.sheetView;
    precision.reset(b.sheetCursor);
    if (b.resized) view.fit();
    refresh(); scheduleSave();
  }

  function setBenchMode(m: 'wrap' | 'neighbors'): void {
    if (!bench || bench.mode === 'seam' || bench.mode === m) return;
    precision.cancel(); endStroke(false); cancelShape();
    const layout = m === 'wrap' ? wrapLayout(bench.tile) : neighborLayout(bench.grid, bench.tile, sheet.width, sheet.height);
    bench.hist.setLayout(layout);
    bench.mode = m;
    if (m !== 'neighbors') bench.assigning = false;
    refresh();
  }

  // Nachbarn belegen: Tipp auf einen Platz öffnet das Mini-Blatt; die Mitte bleibt die bearbeitete Kachel
  const tilePicker = createTilePickerDialog();
  /** Laufender Tipp zum Belegen eines Platzes (Bildschirmkoordinaten beim Aufsetzen) */
  let assignTap: { id: number; sx: number; sy: number } | null = null;
  async function assignSlotAt(x: number, y: number): Promise<void> {
    const b = bench;
    if (!b) return;
    const layout = b.hist.currentLayout;
    const i = slotAt(layout, b.grid, x, y);
    if (i === null) return;
    if (i === Math.floor(layout.slots.length / 2)) { showToast('Die Mitte ist die bearbeitete Kachel'); return; }
    const pick = await tilePicker.open({
      doc: sheet, grid: b.grid, title: 'Kachel für diesen Platz', allowClear: true, mark: layout.slots[i],
    });
    // Inzwischen geschlossen oder umgeschaltet: nichts mehr ändern
    if (!pick || bench !== b || b.hist.currentLayout !== layout) return;
    const slots = [...layout.slots];
    slots[i] = pick === 'clear' ? null : pick;
    b.hist.setLayout({ ...layout, slots });
    refresh();
  }

  /**
   * Nach einem Größenwechsel des Blatts (Leinwand ändern, Undo/Redo darüber): Auswahl und Gesten haben die alte
   * Größe und werden verworfen, der Präzisionscursor ins Bild begrenzt, die Ansicht neu eingepasst.
   */
  function afterSizeChange(): void {
    cancelSelGesture();
    session.deselect(); // keine schwebende Auswahl: vor resize abgesetzt bzw. vor Undo/Redo abgebrochen
    shapeStart = shapeEnd = null;
    const [cx, cy] = precision.cursor;
    precision.reset([Math.min(cx, doc.width - 1), Math.min(cy, doc.height - 1)]);
    panel.invalidate(); framesPanel.invalidate();
    view.fit();
  }

  /**
   * Leinwand des offenen Projekts ändern, Inhalt behalten (Anker oben links; ein Undo-Schritt).
   * Mit `tile` wird außerdem das Kachel-Raster auf diese Kachelgröße gesetzt (Versatz 0, an; kein Undo-Schritt).
   * 'locked' in der Werkbank, 'budget' bei zu wenig Speicher (Hinweis, nichts geändert).
   */
  function resizeCanvas(w: number, h: number, tile?: { w: number; h: number }): 'resized' | 'unchanged' | 'budget' | 'locked' {
    if (bench) return 'locked';
    settleSelection(); setStamping(false); cancelSelGesture();
    precision.cancel(); endStroke(false); cancelShape(); history.commitProps();
    const same = w === sheet.width && h === sheet.height;
    if (!same && !history.resize(w, h)) { showToast('Zu wenig Speicher für diese Größe'); return 'budget'; }
    if (tile) sheet.tileGrid = { ...sheet.tileGrid, on: true, w: tile.w, h: tile.h, ox: 0, oy: 0 };
    if (!same) afterSizeChange();
    refresh(); scheduleSave();
    return same ? 'unchanged' : 'resized';
  }

  function attach(newDoc: PixelDocument): void {
    bench = null; // eine offene Werkbank gehört zum alten Blatt; doc/history/view werden unten ohnehin ersetzt
    stampStroke = null; stamping = false; // reset() verwirft auch einen offenen Stempelzug
    session.reset(); selGesture = null;
    shapeStart = shapeEnd = null;
    panel.close();
    framesPanel.close();
    panel.invalidate();
    framesPanel.invalidate();
    sheet = doc = newDoc; history = new History(doc); view = new Viewport(canvas, doc);
    precision.reset([Math.floor(doc.width / 2), Math.floor(doc.height / 2)]);
    view.fit(); refresh();
  }

  function refresh(): void {
    $('tiles').classList.toggle('active', sheet.tileGrid.on);
    for (const id of BENCH_LOCKED) $<HTMLButtonElement>(id).disabled = bench !== null;
    root.querySelector<HTMLButtonElement>('[data-tool=select]')!.disabled = bench !== null;
    view.shade = bench ? emptyRects(bench.hist.currentLayout, bench.grid, sheet.width, sheet.height) : null;
    benchBar.setVisible(bench !== null && !bench.blend);
    if (bench) benchBar.refresh();
    blendBar.setVisible(!!bench?.blend);
    if (bench?.blend) blendBar.refresh();
    view.onion = onionFrames(doc);
    view.scaleHandles = scaleHandles();
    view.scaleLabel = scaleLabel();
    if (precisionActive()) {
      const [cx, cy] = precision.cursor;
      view.cursor = { x: cx, y: cy, draw: precision.mode === 'draw' };
      loupe.update(
        loupeCells(doc.composite(), doc.width, doc.height, cx, cy),
        precision.mode === 'draw',
        loupeSide(view.panX + cx * view.zoom, view.panY + cy * view.zoom, view.zoom),
      );
    } else {
      view.cursor = null; loupe.hide();
    }
    view.selectionOverlay = session.selection ? { edges: session.selection.edges(), floating: session.floating } : null;
    view.render();
    // Während der Übergangs-Vorschau kein Undo/Redo (die Vorschau steht nur in der Werkbank)
    $<HTMLButtonElement>('undo').disabled = !!bench?.blend || (!history.canUndo && !session.isFloating);
    $<HTMLButtonElement>('redo').disabled = !!bench?.blend || !history.canRedo || session.isFloating;
    panel.refresh();
    framesPanel.refresh();
    selectionBar.refresh();
    renderSelColors();
    precisionBar.refresh();
  }

  let saveTimer = 0;
  function scheduleSave(): void {
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => { if (!session.isFloating) host.onChange(); }, 500);
  }

  function renderSwatches(): void {
    const box = $('swatches'); box.innerHTML = '';
    palette.forEach(c => {
      const b = document.createElement('button');
      b.className = 'swatch' + (c === color ? ' active' : '');
      b.style.background = toCss(c);
      b.onclick = () => { color = c; renderSwatches(); scheduleSave(); if (recolorFrom !== null) applyRecolor(c); };
      box.appendChild(b);
    });
  }

  // ---- Farben der Auswahl austauschen ----
  const colorsVisible = () => colorsMode && tool === 'select' && !bench && session.hasSelection;

  /** Reihe mit den Farben der Auswahl (aktive Ebene, aktueller Frame; schwebend: die schwebenden Pixel) */
  function renderSelColors(): void {
    const row = $('selColors');
    const show = colorsVisible();
    row.hidden = !show;
    if (!show) { recolorFrom = null; return; }
    const f = session.floating;
    const colors = f ? selectionColors(f.pixels, f.mask) : selectionColors(doc.cel(doc.activeId, doc.currentFrameId), session.selection!.mask);
    if (recolorFrom !== null && !colors.includes(recolorFrom)) recolorFrom = null;
    const box = $('selSwatches'); box.innerHTML = '';
    if (!colors.length) { box.textContent = 'keine Farben'; return; }
    for (const c of colors) {
      const b = document.createElement('button');
      b.className = 'swatch' + (c === recolorFrom ? ' active' : '');
      b.style.background = toCss(c);
      b.title = c === recolorFrom ? 'Wird ersetzt – jetzt Zielfarbe in der Palette wählen' : 'Diese Farbe ersetzen';
      b.setAttribute('aria-pressed', String(c === recolorFrom));
      b.onclick = () => {
        recolorFrom = recolorFrom === c ? null : c;
        if (recolorFrom !== null) showToast('Jetzt die neue Farbe in der Palette wählen');
        refresh();
      };
      box.appendChild(b);
    }
  }

  /** Ersetzt recolorFrom in der Auswahl durch `to` (ein Undo-Schritt); die neue Farbe bleibt zum Weitertauschen gewählt. */
  function applyRecolor(to: Color): void {
    const from = recolorFrom;
    if (from === null || !session.hasSelection) return;
    const r = doc.drawBlockReason();
    if (r) { showToast(r === 'locked' ? 'Ebene gesperrt' : 'Ebene ausgeblendet'); return; }
    session.commit(); // schwebende Auswahl erst absetzen, dann in der Ebene tauschen
    const sel = session.selection;
    if (!sel) return;
    const n = recolorSelection(history, doc.cel(doc.activeId, doc.currentFrameId), sel.mask, doc.width, from, to);
    if (n) { recolorFrom = to; scheduleSave(); }
    refresh();
  }

  // ---- Eingabe: 1 Finger zeichnen, 2 Finger Pinch/Pan ----
  const pointers = new Map<number, { x: number; y: number }>();
  let drawing = false;
  let gesture: { dist: number; cx: number; cy: number; zoom: number } | null = null;

  const local = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top];
  };
  // Auswahl-Geste: erst ab TAP_THRESHOLD_PX Bildschirmdistanz Verschieben (Inhalt folgt dem Finger)
  // oder Rechteck aufziehen; darunter ist es ein Tap (Abwählen bzw. nichts).
  let selGesture:
    | { kind: 'pending'; sx: number; sy: number; x: number; y: number; inside: boolean; path?: Array<[number, number]> }
    // box: Auswahlrechteck beim Start, x0/y0: Startpunkt (Dokumentpixel); daraus die ungerastete Wunschposition
    | { kind: 'move'; box: Box; x0: number; y0: number }
    | { kind: 'rect'; x0: number; y0: number; x1: number; y1: number }
    | { kind: 'lasso'; points: Array<[number, number]> }
    | { kind: 'scale'; handle: HandleId; start: Box; base: Floating | null; wasFloating: boolean; sx: number; sy: number }
    | null = null;

  function cancelSelGesture(): void {
    clearLongPress();
    const g = selGesture;
    if (g?.kind === 'scale' && g.base) {
      // War die Auswahl vorher nicht angehoben, wird auch das Anheben zurückgenommen
      if (g.wasFloating) session.restoreScale(g.base); else session.cancel();
    }
    selGesture = null; view.selectionPreview = null;
  }

  // ---- Auswahl skalieren: Griffe um das Auswahlrechteck ----
  /** Rechteck der Auswahl in Dokumentpixeln (schwebend: das schwebende Rechteck) */
  function selectionBox(): Box | null {
    const f = session.floating;
    if (f) return { x: f.x, y: f.y, w: f.w, h: f.h };
    return session.selection?.bounds() ?? null;
  }

  function scaleHandles(): HandleGeom[] | null {
    // Im Stempelmodus gehören alle Ein-Finger-Gesten dem Stempeln: keine Griffe
    const b = tool === 'select' && !stamping && session.hasSelection ? selectionBox() : null;
    if (!b) return null;
    const r = canvas.getBoundingClientRect();
    const rect = { x: view.panX + b.x * view.zoom, y: view.panY + b.y * view.zoom, w: b.w * view.zoom, h: b.h * view.zoom };
    const touch = window.matchMedia('(orientation: landscape)').matches ? 40 : 44;
    return handleLayout(rect, { width: r.width, height: r.height }, touch);
  }

  function scaleLabel(): { x: number; y: number; text: string } | null {
    const f = session.floating;
    if (selGesture?.kind !== 'scale' || !f) return null;
    const r = canvas.getBoundingClientRect();
    const x = view.panX + (f.x + f.w / 2) * view.zoom;
    const y = view.panY + (f.y + f.h) * view.zoom + 64;
    return { x: Math.min(Math.max(x, 40), r.width - 40), y: Math.min(y, r.height - 20), text: `${f.w}×${f.h}` };
  }

  /** Angehoben wird erst beim ersten Ziehen, das die Größe wirklich ändert (ein bloßes Antippen eines Griffs ändert nichts). */
  function beginScaleGesture(handle: HandleId, sx: number, sy: number): void {
    const start = selectionBox();
    if (!start) return;
    selGesture = { kind: 'scale', handle, start, base: null, wasFloating: session.isFloating, sx, sy };
  }

  function selectionDown(sx: number, sy: number, x: number, y: number): void {
    const hs = scaleHandles();
    const hit = hs ? hitHandle(hs, sx, sy) : null;
    if (hit) { beginScaleGesture(hit, sx, sy); return; }
    selGesture = { kind: 'pending', sx, sy, x, y, inside: selMode === 'replace' && session.hitTest(x, y) };
    if (selShape === 'rect' && sheet.tileGrid.on) startLongPress(x, y);
    if (selShape === 'lasso' && !selGesture.inside) selGesture.path = [[x, y]];
  }

  function selectionMove(sx: number, sy: number, x: number, y: number): void {
    let g = selGesture; if (!g) return;
    if (g.kind === 'scale') {
      // Einrasten nach resizeBox; die Prüfung „unverändert → noch nicht anheben" läuft auf der gerasteten Box
      const raw = resizeBox(g.handle, g.start, (sx - g.sx) / view.zoom, (sy - g.sy) / view.zoom);
      const box = snapResize(g.handle, g.start, raw, selGrid(), view.zoom);
      if (!g.base) {
        if (box.x === g.start.x && box.y === g.start.y && box.w === g.start.w && box.h === g.start.h) return;
        const r = session.beginScale();
        if (r.reason === 'locked' || r.reason === 'hidden') {
          showToast(r.reason === 'locked' ? 'Ebene gesperrt' : 'Ebene ausgeblendet'); selGesture = null; return;
        }
        if (!r.base) { selGesture = null; return; }
        g.base = r.base;
      }
      session.scaleTo(g.base, box);
      return;
    }
    if (g.kind === 'pending') {
      if (g.path) appendPathPoint(g.path, x, y); // Lasso sammelt ab Pointerdown, zeigt aber erst über der Schwelle
      if (!exceedsTapThreshold(g.sx, g.sy, sx, sy)) return;
      clearLongPress();
      const k = classifyGesture(selShape, selMode, g.inside, true);
      if (k === 'move') {
        const box = selectionBox();
        if (!box) { selGesture = null; return; }
        g = selGesture = { kind: 'move', box, x0: g.x, y0: g.y };
      }
      else if (k === 'lasso') g = selGesture = { kind: 'lasso', points: g.path ?? [[g.x, g.y]] };
      else if (k === 'rect') g = selGesture = { kind: 'rect', x0: g.x, y0: g.y, x1: g.x, y1: g.y };
      else { selGesture = null; return; } // Zauberstab reagiert nur auf Tippen
    }
    if (g.kind === 'lasso') {
      appendPathPoint(g.points, x, y);
      view.selectionPreview = { kind: 'path', points: g.points };
      return;
    }
    if (g.kind === 'rect') {
      g.x1 = x; g.y1 = y; view.selectionPreview = { kind: 'rect', ...snapRect(g, selGrid(), view.zoom) };
      return;
    }
    // Ziel immer aus der Wunschposition (Start + Fingerweg), nicht aus der gerasteten Zwischenlage: kein Drift
    const target = snapMove({ ...g.box, x: g.box.x + x - g.x0, y: g.box.y + y - g.y0 }, selGrid(), view.zoom);
    const cur = selectionBox();
    if (!cur) return;
    const dx = target.x - cur.x, dy = target.y - cur.y;
    if (!dx && !dy) return;
    const r = session.moveBy(dx, dy);
    if (r === 'locked' || r === 'hidden') {
      showToast(r === 'locked' ? 'Ebene gesperrt' : 'Ebene ausgeblendet'); selGesture = null; return;
    }
  }

  /** Tipp mit Rechteck-Auswahl bei Kachel-Raster: Kachel mit Inhalt wählen, leere Kachel bzw. außerhalb hebt auf (Neu). */
  function tileTap(x: number, y: number): void {
    // Schwebende Auswahl erst absetzen: sonst wäre ihre Quellkachel (das Loch) leer
    session.commit();
    const t = tileTapAction(doc.tileGrid, x, y, selMode, doc.cel(doc.activeId, doc.currentFrameId), doc.width, doc.height);
    if (t.kind === 'select') session.select(Selection.rect(doc.width, doc.height, t.rect.x0, t.rect.y0, t.rect.x1, t.rect.y1), selMode);
    else if (t.kind === 'deselect') session.deselect();
    scheduleSave();
  }

  function selectionUp(): void {
    clearLongPress();
    const g = selGesture; selGesture = null; view.selectionPreview = null;
    if (!g || g.kind === 'scale') return;
    if (g.kind === 'pending') {
      if (selShape === 'rect' && doc.tileGrid.on && tileSelect) { tileTap(g.x, g.y); return; }
      const k = classifyGesture(selShape, selMode, g.inside, false);
      if (k === 'wand') { wandSelect(session, doc, g.x, g.y, wandAll, selMode); scheduleSave(); }
      else if (k === 'deselect') { session.deselect(); scheduleSave(); }
      return;
    }
    if (g.kind === 'lasso') {
      if (new Set(g.points.map(([px, py]) => `${px},${py}`)).size < 3) return;
      session.select(Selection.polygon(doc.width, doc.height, g.points), selMode);
      scheduleSave();
      return;
    }
    if (g.kind !== 'rect') return;
    const r = snapRect(g, selGrid(), view.zoom);
    session.select(Selection.rect(doc.width, doc.height, r.x0, r.y0, r.x1, r.y1), selMode);
    scheduleSave();
  }

  const paintColor = () => (tool === 'eraser' ? 0 : color);

  // ---- Formen: Vorschau beim Ziehen, ein Undo-Schritt beim Loslassen ----
  let filledShapes = false;
  let shapeStart: [number, number] | null = null;
  let shapeEnd: [number, number] | null = null;

  const isShape = (t: ToolName): t is ShapeTool => t === 'line' || t === 'rect' || t === 'ellipse';

  function shapePoints(t: ShapeTool, a: [number, number], b: [number, number]): Array<[number, number]> {
    if (t === 'line') return linePoints(a[0], a[1], b[0], b[1]);
    if (t === 'rect') return rectPoints(a[0], a[1], b[0], b[1], filledShapes);
    return ellipsePoints(a[0], a[1], b[0], b[1], filledShapes);
  }

  function updateShapePreview(): void {
    if (!shapeStart || !shapeEnd || !isShape(tool)) { view.preview = null; return; }
    view.preview = { points: shapePoints(tool, shapeStart, shapeEnd), color };
  }

  function cancelShape(): void {
    shapeStart = shapeEnd = null; view.preview = null;
  }

  function commitShape(): void {
    if (shapeStart && shapeEnd && isShape(tool)) {
      history.begin();
      for (const [px, py] of shapePoints(tool, shapeStart, shapeEnd)) history.set(px, py, color);
      history.commit();
      scheduleSave();
    }
    cancelShape();
  }

  function apply(x: number, y: number): void {
    if (tool === 'pen' || tool === 'eraser') stroke.point(x, y, paintColor());
  }

  function endStroke(commit: boolean): boolean {
    if (!drawing) return false;
    drawing = false;
    if (stroke.active) return stroke.end(commit);
    if (commit) return history.commit();
    history.cancel();
    return false;
  }

  let lastPointerType = '';
  // Mittlere Maustaste: Zeichenfläche ziehen (unabhängig vom Werkzeug; zeichnet nie)
  let midPan: { id: number; x: number; y: number } | null = null;
  canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); // kein Autoscroll
  canvas.addEventListener('pointerdown', e => {
    if (e.button === 1 && e.pointerType === 'mouse') {
      e.preventDefault();
      if (!midPan) {
        canvas.setPointerCapture(e.pointerId);
        const [mx, my] = local(e);
        midPan = { id: e.pointerId, x: mx, y: my };
      }
      return;
    }
    lastPointerType = e.pointerType;
    // Rechte Maustaste im Auswahlwerkzeug: gehört dem Kontextmenü (kein Tipp, kein Aufziehen)
    if (e.pointerType === 'mouse' && e.button === 2 && tool === 'select') return;
    canvas.setPointerCapture(e.pointerId);
    const [cx, cy] = local(e);
    pointers.set(e.pointerId, { x: cx, y: cy });
    if (pointers.size === 2) {
      assignTap = null;
      cancelStampStroke();
      endStroke(false); // zweiter Finger: laufenden Strich bzw. Form verwerfen
      precision.cancel();
      cancelShape(); cancelSelGesture();
      const [a, b] = [...pointers.values()];
      gesture = { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, zoom: view.zoom };
      refresh(); return;
    }
    if (pointers.size > 2) return;
    if (bench?.blend) return; // Übergangs-Vorschau: ein Finger malt nicht (zwei Finger zoomen weiter)
    // Plätze belegen: erst beim Loslassen (Tipp), damit Loslassen und Klick nicht im Mini-Blatt landen
    if (bench?.assigning) { assignTap = { id: e.pointerId, sx: cx, sy: cy }; return; }
    if (precisionActive()) { precision.down(cx, cy, e.timeStamp); return; }
    const [x, y] = view.toDoc(cx, cy);
    if (tool === 'select' && stamping) { stampDown(x, y); refresh(); return; }
    if (tool === 'select') { selectionDown(cx, cy, x, y); refresh(); return; }
    if (tool === 'picker') {
      // Weitere Bewegung und Loslassen malen nicht: drawing/shapeStart bleiben leer
      if (pickAt(x, y)) switchAfterPick();
      refresh();
      return;
    }
    const reason = doc.drawBlockReason();
    if (reason) { showToast(reason === 'locked' ? 'Ebene gesperrt' : 'Ebene ausgeblendet'); return; }
    if (isShape(tool)) {
      shapeStart = shapeEnd = [x, y]; updateShapePreview(); refresh(); return;
    }
    drawing = true;
    if (tool === 'fill') history.begin(); else stroke.begin();
    if (tool === 'fill') { floodFill(doc, history, x, y, color); endStroke(true); scheduleSave(); }
    else apply(x, y);
    refresh();
  });

  canvas.addEventListener('pointermove', e => {
    if (midPan && midPan.id === e.pointerId) {
      const [mx, my] = local(e);
      view.panX += mx - midPan.x; view.panY += my - midPan.y;
      midPan.x = mx; midPan.y = my;
      refresh(); return;
    }
    const p = pointers.get(e.pointerId); if (!p) return;
    const [cx, cy] = local(e);
    p.x = cx; p.y = cy;
    if (gesture && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      view.panX += mx - gesture.cx; view.panY += my - gesture.cy;
      view.zoomAt(mx, my, Math.round(gesture.zoom * dist / Math.max(gesture.dist, 1)));
      gesture.cx = mx; gesture.cy = my; gesture.zoom = view.zoom; gesture.dist = dist;
      refresh(); return;
    }
    if (precisionActive() && pointers.size === 1) { precision.move(cx, cy); return; }
    if (stampStroke) { const [x, y] = view.toDoc(cx, cy); stampMove(x, y); refresh(); return; }
    if (selGesture) { const [x, y] = view.toDoc(cx, cy); selectionMove(cx, cy, x, y); refresh(); return; }
    if (shapeStart) {
      shapeEnd = view.toDoc(cx, cy); updateShapePreview(); refresh(); return;
    }
    if (!drawing) return;
    const [x, y] = view.toDoc(cx, cy);
    apply(x, y); refresh();
  });

  function release(e: PointerEvent): void {
    if (midPan && midPan.id === e.pointerId) { midPan = null; return; }
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size < 2) gesture = null;
    if (assignTap?.id === e.pointerId) {
      const t = assignTap; assignTap = null;
      const [cx, cy] = local(e);
      if (!exceedsTapThreshold(t.sx, t.sy, cx, cy)) { const [x, y] = view.toDoc(t.sx, t.sy); void assignSlotAt(x, y); }
      return;
    }
    if (precisionActive()) { const [cx, cy] = local(e); precision.up(cx, cy, e.timeStamp); return; }
    if (stampStroke) { stampUp(); refresh(); return; }
    if (selGesture) { selectionUp(); refresh(); return; }
    if (shapeStart) { commitShape(); refresh(); return; }
    if (drawing) { endStroke(true); scheduleSave(); refresh(); }
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', e => { assignTap = null; cancelStampStroke(); precision.cancel(); endStroke(false); cancelShape(); cancelSelGesture(); release(e); refresh(); });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    view.zoomAt(e.offsetX, e.offsetY, view.zoom + (e.deltaY < 0 ? 1 : -1)); refresh();
  }, { passive: false });
  // Rechtsklick (Maus) auf eine Kachel: wie langes Drücken. Bei Berührung übernimmt das lange Drücken (kein Doppeltes Öffnen).
  canvas.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (lastPointerType !== 'mouse' || tool !== 'select' || stamping || bench || selShape !== 'rect' || !sheet.tileGrid.on) return;
    const r = canvas.getBoundingClientRect();
    const [x, y] = view.toDoc(e.clientX - r.left, e.clientY - r.top);
    const t = tileUnder(sheet.tileGrid, x, y, sheet.width, sheet.height);
    if (!t) return;
    selectTileRef(t);
    void openTileMenu(t);
  });

  function selectTool(next: ToolName): void {
    if (next !== 'select') setStamping(false);
    settleSelection();
    if (tool === 'select' && next !== 'select') { session.deselect(); cancelSelGesture(); }
    endStroke(false); cancelShape();
    tool = next;
    if (isPaintTool(next)) lastPaintTool = next;
    precision.setTool(tool);
    root.querySelectorAll<HTMLElement>('[data-tool]').forEach(x => x.classList.toggle('active', x.dataset.tool === next));
    $('fillMode').hidden = !(tool === 'rect' || tool === 'ellipse');
    $('brushWrap').hidden = !(tool === 'pen' || tool === 'eraser');
    selectionBar.setVisible(tool === 'select');
    refresh();
  }

  /** Übernimmt die Farbe unter (x, y); false bei transparentem Pixel oder außerhalb des Bildes. */
  function pickAt(x: number, y: number): boolean {
    const c = doc.getComposite(x, y);
    if (!c) return false;
    color = c; renderSwatches();
    return true;
  }

  /** Nach erfolgreicher Pipette zum zuletzt benutzten Malwerkzeug wechseln; liefert die Rücknahme des Wechsels. */
  function switchAfterPick(): (() => void) | null {
    if (tool !== 'picker') return null;
    selectTool(lastPaintTool);
    return () => selectTool('picker');
  }

  // ---- Buttons ----
  root.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(b => {
    b.onclick = () => selectTool(b.dataset.tool as ToolName);
  });
  $<HTMLInputElement>('brushSize').oninput = e => {
    brushSize = Number((e.currentTarget as HTMLInputElement).value) || 1;
    $('brushOut').textContent = String(brushSize);
  };
  $('fillMode').onclick = e => {
    filledShapes = !filledShapes;
    (e.currentTarget as HTMLElement).textContent = filledShapes ? '◼' : '▢';
    (e.currentTarget as HTMLElement).classList.toggle('active', filledShapes);
  };
  $('undo').onclick = () => {
    if (bench?.blend) return;
    if (undoAction(session) === 'cancel') { session.cancel(); refresh(); scheduleSave(); return; }
    precision.cancel(); endStroke(false); cancelShape(); history.commitProps();
    undoRedo(() => history.undo()); };
  $('redo').onclick = () => { if (bench?.blend) return; precision.cancel(); endStroke(false); cancelShape(); history.commitProps(); undoRedo(() => history.redo()); };
  /** Undo/Redo ausführen; hat sich dabei die Größe geändert (Schritt resize), Auswahl verwerfen und neu einpassen */
  function undoRedo(run: () => void): void {
    const w = doc.width, h = doc.height;
    run();
    if (doc.width !== w || doc.height !== h) afterSizeChange();
    panel.invalidate(); framesPanel.invalidate(); refresh(); scheduleSave();
  }
  // Tastatur: Strg/Cmd+Z = Rückgängig, Strg/Cmd+Umschalt+Z oder Strg+Y = Wiederholen (wie die Buttons; gesperrte Buttons tun nichts)
  listen(document, 'keydown', e => {
    if (isTypingTarget(e.target as HTMLElement | null)) return;
    if (pointers.size > 0 || document.querySelector('dialog[open]')) return;
    if (bench && e.key === 'Escape') { e.preventDefault(); if (bench.blend) cancelBlend(); else closeBench(); return; }
    const action = shortcutFor(e);
    if (action) { e.preventDefault(); $(action).click(); return; }
    const selAction = tool === 'select' ? selectionShortcutFor(e) : null;
    if (!selAction) return;
    if (selAction === 'none' && stamping) { e.preventDefault(); setStamping(false); return; } // Esc beendet zuerst das Stempeln
    e.preventDefault();
    selectionBar.el.querySelector<HTMLButtonElement>(`[data-act=${selAction}]`)?.click();
  });
  $('layersBtn').onclick = () => { framesPanel.close(); panel.toggle(); refresh(); };
  $('framesBtn').onclick = () => { panel.close(); framesPanel.toggle(); refresh(); };
  const syncPrecisionBtn = () => $('precision').classList.toggle('active', settings.on);
  $('precision').onclick = () => {
    settings = { ...settings, on: !settings.on }; saveSettings(settings);
    precision.reset(precision.cursor); // laufende Berührung verwerfen, Modus Bewegen, Cursor bleibt
    syncPrecisionBtn(); refresh();
  };
  // Kachel-Raster: Tippen schaltet um, langes Drücken (oder Rechtsklick) öffnet die Einstellungen
  const tileDlg = createTileGridDialog({
    get: () => sheet.tileGrid,
    set: g => { sheet.tileGrid = g; refresh(); scheduleSave(); },
  });
  const openTileDlg = () => { settleSelection(); tileDlg.open(); };
  {
    const btn = $('tiles');
    let timer = 0, longPressed = false;
    const clear = () => { window.clearTimeout(timer); timer = 0; };
    btn.addEventListener('pointerdown', () => {
      longPressed = false; clear();
      timer = window.setTimeout(() => { longPressed = true; timer = 0; openTileDlg(); }, 500);
    });
    for (const t of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(t, clear);
    btn.addEventListener('contextmenu', e => { e.preventDefault(); if (!longPressed) { clear(); openTileDlg(); } });
    btn.addEventListener('click', () => {
      if (longPressed) { longPressed = false; return; } // langes Drücken hat den Dialog geöffnet
      sheet.tileGrid = { ...sheet.tileGrid, on: !sheet.tileGrid.on };
      refresh(); scheduleSave();
      const g = sheet.tileGrid;
      if (g.on) showToast(`Kachel-Raster ${g.w}×${g.h} – lange drücken für Einstellungen`);
    });
  }
  $('grid').onclick = e => { view.showGrid = !view.showGrid; (e.currentTarget as HTMLElement).classList.toggle('active', view.showGrid); refresh(); };
  $('custom').onclick = () => { const i = $<HTMLInputElement>('colorInput'); i.value = toHex(color); i.click(); };
  $<HTMLInputElement>('colorInput').onchange = e => {
    color = fromHex((e.target as HTMLInputElement).value);
    if (!palette.includes(color)) palette = [color, ...palette.slice(0, 15)];
    renderSwatches(); scheduleSave();
    if (recolorFrom !== null) applyRecolor(color);
  };
  const newImageDlg = createNewImageDialog({
    getSize: () => ({ width: sheet.width, height: sheet.height }),
    getGrid: () => sheet.tileGrid,
    createNew: img => {
      if (!img.tile) { host.requestNewProject({ width: img.width, height: img.height }); return; }
      // Tileset: fertiger Inhalt mit Raster an; Palette und Farbe wie bisher aus dem offenen Projekt
      const d = new PixelDocument(img.width, img.height);
      d.tileGrid = { ...sheet.tileGrid, on: true, w: img.tile.w, h: img.tile.h, ox: 0, oy: 0 };
      host.requestNewProject({ width: img.width, height: img.height }, encodeKlexel(d, palette, color));
    },
    resize: img => { resizeCanvas(img.width, img.height, img.tile); },
  });
  $('new').onclick = () => { if (bench) return; settleSelection(); newImageDlg.open(); };

  // "Über Klexel": Antippen der Marke oben links
  const about = createAboutDialog();
  const openAbout = () => { settleSelection(); about.open(); };
  $('brand').addEventListener('click', openAbout);
  $('brand').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAbout(); }
  });
  $('export').onclick = async () => {
    settleSelection();
    const scale = Math.max(1, Math.floor(512 / Math.max(sheet.width, sheet.height)));
    await saveBlob(await exportPng(sheet, scale), 'pixelart.png', 'image/png');
  };
  // "Foto": Bild laden, herunterrechnen und auf eine Palette abbilden (ersetzt nach Rückfrage das aktuelle Bild)
  const photoDlg = createPhotoDialog({
    getDoc: () => sheet,
    getPalette: () => palette,
    onApply: d => { keepTileGrid(d); attach(d); scheduleSave(); },
  });
  $('photo').onclick = () => { settleSelection(); $('photoFile').click(); };
  $<HTMLInputElement>('photoFile').onchange = async e => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) await photoDlg.open(f);
  };
  // "Konsolenimport": PICO-8 (.p8) / Picotron (.gfx) laden (ersetzt nach Rückfrage das aktuelle Bild)
  const consoleImportDlg = createConsoleImportDialog({
    getDoc: () => sheet,
    onApply: d => { keepTileGrid(d); attach(d); scheduleSave(); },
  });
  $('consoleImport').onclick = () => { settleSelection(); $('consoleFile').click(); };
  $<HTMLInputElement>('consoleFile').onchange = async e => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) await consoleImportDlg.open(f);
  };
  // "Link teilen": das Bild als Link (Bild im Teil nach #) verschicken
  const shareDlg = createShareDialog({
    getImage: () => ({ width: sheet.width, height: sheet.height, pixels: sheet.compositeFrame(sheet.currentFrameId).slice() }),
  });
  $('share').onclick = () => { settleSelection(); void shareDlg.open(); };
  $('import').onclick = () => { settleSelection(); $('file').click(); };
  $<HTMLInputElement>('file').onchange = async e => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0]; if (!f) return;
    try { attach(await importPng(f)); scheduleSave(); } catch (err) { alert((err as Error).message); }
    input.value = '';
  };
  // Beim Verstecken/Schließen sofort melden (kein 500-ms-Timer: die Seite kann vorher entladen werden)
  function flushSave(): void {
    session.commit();
    clearTimeout(saveTimer);
    host.onChange();
    refresh();
  }
  listen(document, 'visibilitychange', () => { if (document.hidden) flushSave(); });
  listen(window, 'pagehide', flushSave);
  // resize: inaktiv nur vormerken, beim Aktivieren nachholen
  let resizedWhileInactive = false;
  const onResize = () => {
    if (!isActive()) { resizedWhileInactive = true; return; }
    if (bench) bench.resized = true; // das Blatt beim Schließen neu einpassen
    view.fit(); refresh();
  };
  window.addEventListener('resize', onResize);
  removers.push(() => window.removeEventListener('resize', onResize));

  // Leisten einklappen (Zustand bleibt erhalten); danach Ansicht neu einpassen
  const COLLAPSE_KEY = 'pixelart.collapsed';
  function setCollapsed(on: boolean): void {
    app.classList.toggle('collapsed', on);
    try { localStorage.setItem(COLLAPSE_KEY, on ? '1' : '0'); } catch { /* Speicher gesperrt */ }
    requestAnimationFrame(() => { view.fit(); refresh(); });
  }
  $('toggle').onclick = () => setCollapsed(!app.classList.contains('collapsed'));
  try { if (localStorage.getItem(COLLAPSE_KEY) === '1') app.classList.add('collapsed'); } catch { /* ignorieren */ }
  // Größenänderungen der Fläche (z. B. Adressleiste, Drehen) neu zeichnen, Zoom/Pan bleiben
  const stageObserver = new ResizeObserver(() => refresh());
  stageObserver.observe($('stage'));

  // ---- Start ----
  renderSwatches();
  precision.setTool(tool);
  precision.reset([Math.floor(doc.width / 2), Math.floor(doc.height / 2)]);
  syncPrecisionBtn();
  view.fit(); refresh();
  // Link öffnen: das Bild steckt im Teil nach # (siehe share/link.ts). Der Dialog erscheint erst nach dem Laden des gespeicherten Standes.
  const LINK_ERRORS = {
    corrupt: 'Der Link ist beschädigt oder unvollständig.',
    newer: 'Dieser Link stammt von einer neueren Version von Klexel. Bitte Klexel aktualisieren.',
    'no-decompress': 'Dein Browser kann diesen Link nicht lesen.',
  } as const;
  const clearHash = () => { if (location.hash) window.history.replaceState(null, '', location.pathname + location.search); };
  // "In Klexel bearbeiten" legt ein neues Projekt mit dem Bild an (ersetzt nicht das aktuelle)
  const linkDlg = createLinkOpenDialog({
    onApply: image => host.requestNewProject({ width: image.width, height: image.height, image }),
    onClose: clearHash,
  });
  // Höchstens ein Lesevorgang zugleich und kein zweiter Dialog: Einhängen, eigener hashchange und followLink der
  // Hülle dürfen sich überschneiden
  let linkReading = false;
  async function openLinkFromHash(): Promise<void> {
    if (linkReading || $('linkDlg')?.hasAttribute('open')) return;
    linkReading = true;
    let r: Awaited<ReturnType<typeof readShareLink>>;
    try { r = await readShareLink(location.hash); } finally { linkReading = false; }
    if (!r) return;
    if (r.ok) { settleSelection(); linkDlg.open(r.image, r.colors); return; }
    showToast(LINK_ERRORS[r.error], 4000);
    clearHash();
  }
  // Nur im aktiven Bereich lesen (isActive: Klexel aktiv UND die Hülle gibt ihn frei, also sichtbar und kein Wechsel):
  // sonst läge der modale Dialog im verdeckten/inerten #app. Verdeckt wechselt die Hülle bei einem Link selbst und
  // ruft danach followLink(); ein Einhängen während eines Wechsels liest erst bei setActive(true).
  const linkGate = createLinkGate(isActive, () => { void openLinkFromHash(); });
  listen(window, 'hashchange', () => linkGate.hashChanged()); // listen gated zusätzlich mit isActive
  linkGate.mounted();

  return {
    open(payload) {
      const s = decodeKlexel(payload);
      if (!s) throw new Error('Klexel-Projekt ist beschädigt');
      clearTimeout(saveTimer); // keine verspätete Meldung für das vorige Projekt
      palette = s.palette; color = s.color; renderSwatches();
      attach(s.doc);
    },
    snapshot: () => encodeKlexel(sheet, palette, color),
    thumbnail() {
      try {
        const t = thumbnailPixels(sheet.compositeFrame(sheet.frames[0].id), sheet.width, sheet.height);
        return rgbaToPngDataUrl(t.w, t.h, t.rgba);
      } catch {
        return undefined;
      }
    },
    flush: flushSave,
    // Die Hülle ist wegen eines Links zu Klexel gewechselt, während Klexel verdeckt war: Klexel hat den hashchange
    // dann bewusst nicht beachtet (nur im aktiven Bereich); jetzt, nach dem Wechsel, lesen
    followLink: () => linkGate.follow(),
    setActive(on) {
      active = on;
      if (on && resizedWhileInactive) { resizedWhileInactive = false; view.fit(); refresh(); }
      if (on) linkGate.activated();
    },
    destroy() {
      active = false;
      for (const remove of removers.splice(0)) remove();
      stageObserver.disconnect();
      clearTimeout(saveTimer);
      root.replaceChildren();
      root.classList.remove('collapsed');
    },
  };
}
