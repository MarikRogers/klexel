import type { Box } from '../edit/resizeBox';
import type { PixelDocument } from '../model/Document';
import { tileAt, tileRect, type TileGrid } from './grid';
import { clipToImage } from './tileOps';

/** Kachel im Blatt (Spalte, Zeile im Kachel-Raster) */
export interface TileRef { tx: number; ty: number }

/** Plätze der Werkbank, zeilenweise (Index r·cols + c); null = leerer Platz */
export interface BenchLayout { cols: number; rows: number; slots: Array<TileRef | null> }

/** Wrap: dieselbe Kachel in allen neun Plätzen */
export function wrapLayout(t: TileRef): BenchLayout {
  return { cols: 3, rows: 3, slots: Array.from({ length: 9 }, () => ({ ...t })) };
}

/** Nachbarn: Mitte t, ringsum die echten Nachbarn im Blatt; Nachbarn ganz außerhalb des Bildes bleiben leer. */
export function neighborLayout(grid: TileGrid, t: TileRef, width: number, height: number): BenchLayout {
  const slots: Array<TileRef | null> = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const n = { tx: t.tx + dx, ty: t.ty + dy };
      slots.push(clipToImage(tileRect(grid, n.tx, n.ty), width, height) ? n : null);
    }
  }
  return { cols: 3, rows: 3, slots };
}

/** Naht: b rechts neben bzw. unter a */
export function seamLayout(a: TileRef, b: TileRef, dir: 'right' | 'down'): BenchLayout {
  return dir === 'right' ? { cols: 2, rows: 1, slots: [{ ...a }, { ...b }] } : { cols: 1, rows: 2, slots: [{ ...a }, { ...b }] };
}

export function benchSize(layout: BenchLayout, grid: TileGrid): { width: number; height: number } {
  return { width: layout.cols * grid.w, height: layout.rows * grid.h };
}

/** Blatt-Pixel zu einem Werkbank-Pixel; null bei leerem Platz, außerhalb des Bildes oder außerhalb der Werkbank. */
export function benchSource(
  layout: BenchLayout, grid: TileGrid, width: number, height: number, bx: number, by: number,
): { x: number; y: number } | null {
  const c = Math.floor(bx / grid.w), r = Math.floor(by / grid.h);
  if (bx < 0 || by < 0 || c >= layout.cols || r >= layout.rows) return null;
  const t = layout.slots[r * layout.cols + c];
  if (!t) return null;
  const rect = tileRect(grid, t.tx, t.ty);
  const x = rect.x + bx - c * grid.w, y = rect.y + by - r * grid.h;
  return x >= 0 && y >= 0 && x < width && y < height ? { x, y } : null;
}

/** Alle Werkbank-Pixel, deren Quelle das Blatt-Pixel (sx, sy) ist (zum Spiegeln beim Malen). */
export function sameSource(
  layout: BenchLayout, grid: TileGrid, width: number, height: number, sx: number, sy: number,
): Array<[number, number]> {
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return [];
  const { col, row } = tileAt(grid, sx, sy);
  const out: Array<[number, number]> = [];
  layout.slots.forEach((t, i) => {
    if (!t || t.tx !== col || t.ty !== row) return;
    const rect = tileRect(grid, col, row);
    const c = i % layout.cols, r = Math.floor(i / layout.cols);
    out.push([c * grid.w + sx - rect.x, r * grid.h + sy - rect.y]);
  });
  return out;
}

/**
 * Füllt die Werkbank aus dem Blatt: gleiche Ebenen (IDs, Eigenschaften, aktive Ebene), Pixel aus dem aktuellen
 * Frame des Blatts. Pixel ohne Quelle werden transparent. Die Werkbank muss benchSize() groß sein.
 */
export function fillBench(layout: BenchLayout, grid: TileGrid, sheet: PixelDocument, bench: PixelDocument): void {
  const size = benchSize(layout, grid);
  if (bench.width !== size.width || bench.height !== size.height) throw new RangeError('Werkbank hat die falsche Größe');
  const frameId = bench.currentFrameId;
  const { width: W, height: H } = sheet;
  // Abbildung einmal berechnen: Werkbank-Index → Blatt-Index (−1 = keine Quelle)
  const map = new Int32Array(size.width * size.height);
  for (let by = 0; by < size.height; by++) {
    for (let bx = 0; bx < size.width; bx++) {
      const s = benchSource(layout, grid, W, H, bx, by);
      map[by * size.width + bx] = s ? s.y * W + s.x : -1;
    }
  }
  bench.layers = sheet.layers.map(l => {
    const src = l.cels.get(sheet.currentFrameId);
    const cel = new Uint32Array(size.width * size.height);
    if (src) for (let i = 0; i < map.length; i++) if (map[i] >= 0) cel[i] = src[map[i]];
    return { id: l.id, name: l.name, visible: l.visible, locked: l.locked, opacity: l.opacity, cels: new Map([[frameId, cel]]) };
  });
  bench.activeId = sheet.activeId;
  bench.nextId = sheet.nextId;
  bench.touch();
}

/** Passt die Werkbank bei mindestens minZoom auf eine Fläche von stageW × stageH Bildschirmpixeln? */
export function benchFits(layout: BenchLayout, grid: TileGrid, stageW: number, stageH: number, minZoom: number): boolean {
  const { width, height } = benchSize(layout, grid);
  return width * minZoom <= stageW && height * minZoom <= stageH;
}

/** Die Kachel, wenn die Auswahlgrenzen genau einer (auf das Bild beschnittenen) Kachel entsprechen. */
export function selectedTile(grid: TileGrid, bounds: Box | null, width: number, height: number): TileRef | null {
  if (!bounds) return null;
  const { col, row } = tileAt(grid, bounds.x, bounds.y);
  const r = clipToImage(tileRect(grid, col, row), width, height);
  if (!r || r.x !== bounds.x || r.y !== bounds.y || r.w !== bounds.w || r.h !== bounds.h) return null;
  return { tx: col, ty: row };
}

/** Flächen der Werkbank ohne Quelle (leere Plätze, Teile außerhalb des Bildes), zum Abdunkeln; ohne Überlappung. */
export function emptyRects(layout: BenchLayout, grid: TileGrid, width: number, height: number): Box[] {
  const out: Box[] = [];
  layout.slots.forEach((t, i) => {
    const sx = (i % layout.cols) * grid.w, sy = Math.floor(i / layout.cols) * grid.h;
    const slot = { x: sx, y: sy, w: grid.w, h: grid.h };
    const rect = t ? tileRect(grid, t.tx, t.ty) : null;
    const vis = rect ? clipToImage(rect, width, height) : null;
    if (!rect || !vis) { out.push(slot); return; }
    // Sichtbarer Teil in Werkbank-Koordinaten; der Rest des Platzes: oben, unten (volle Breite), links, rechts
    const v = { x: sx + vis.x - rect.x, y: sy + vis.y - rect.y, w: vis.w, h: vis.h };
    const add = (b: Box) => { if (b.w > 0 && b.h > 0) out.push(b); };
    add({ x: sx, y: sy, w: grid.w, h: v.y - sy });
    add({ x: sx, y: v.y + v.h, w: grid.w, h: sy + grid.h - v.y - v.h });
    add({ x: sx, y: v.y, w: v.x - sx, h: v.h });
    add({ x: v.x + v.w, y: v.y, w: sx + grid.w - v.x - v.w, h: v.h });
  });
  return out;
}

/** Kachel unter einer Tipp-Position im Mini-Blatt (Bildschirmpixel, Bild mit `scale` vergrößert); null außerhalb des Bildes. */
export function pickerTile(grid: TileGrid, width: number, height: number, scale: number, px: number, py: number): TileRef | null {
  const x = Math.floor(px / scale), y = Math.floor(py / scale);
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  const { col, row } = tileAt(grid, x, y);
  return { tx: col, ty: row };
}

/** Vergrößerung des Mini-Blatts: größte ganze Zahl, bei der das Bild in maxW × maxH passt, mindestens 1. */
export function pickerScale(width: number, height: number, maxW: number, maxH: number): number {
  return Math.max(1, Math.floor(Math.min(maxW / width, maxH / height)));
}

/** Platzindex unter einem Werkbank-Pixel; null außerhalb der Werkbank. */
export function slotAt(layout: BenchLayout, grid: TileGrid, bx: number, by: number): number | null {
  const c = Math.floor(bx / grid.w), r = Math.floor(by / grid.h);
  if (bx < 0 || by < 0 || c >= layout.cols || r >= layout.rows) return null;
  return r * layout.cols + c;
}

/** Kachel unter einem Bildpixel; null außerhalb des Bildes. */
export function tileUnder(grid: TileGrid, x: number, y: number, width: number, height: number): TileRef | null {
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  const { col, row } = tileAt(grid, x, y);
  return { tx: col, ty: row };
}

/** Auswahlrechteck (einschließlich) einer Kachel, auf das Bild beschnitten; null, wenn sie ganz außerhalb liegt. */
export function tileSelectRect(
  grid: TileGrid, t: TileRef, width: number, height: number,
): { x0: number; y0: number; x1: number; y1: number } | null {
  const r = clipToImage(tileRect(grid, t.tx, t.ty), width, height);
  return r ? { x0: r.x, y0: r.y, x1: r.x + r.w - 1, y1: r.y + r.h - 1 } : null;
}
