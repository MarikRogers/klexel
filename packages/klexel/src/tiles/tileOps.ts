import type { Box } from '../edit/resizeBox';
import { tileAt, tileRect, type TileGrid } from './grid';
import { linePoints } from '../tools/line';

/** Schnitt eines Rechtecks mit dem Bild; null, wenn nichts übrig bleibt. */
export function clipToImage(r: Box, width: number, height: number): Box | null {
  const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y);
  const x1 = Math.min(width, r.x + r.w), y1 = Math.min(height, r.y + r.h);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** true, wenn im (auf das Bild beschnittenen) Rechteck kein Pixel mit Alpha > 0 liegt; fehlendes Cel ist leer. */
export function tileIsEmpty(cel: Uint32Array | undefined, width: number, height: number, rect: Box): boolean {
  const r = clipToImage(rect, width, height);
  if (!cel || !r) return true;
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) if (cel[y * width + x] & 0xff) return false;
  }
  return true;
}

export type TileTap =
  | { kind: 'select'; rect: { x0: number; y0: number; x1: number; y1: number } }
  | { kind: 'deselect' }
  | { kind: 'none' };

/**
 * Wirkung eines Tipps mit der Rechteck-Auswahl bei aktivem Kachel-Raster: Kachel mit Inhalt wird gewählt
 * (Rechteck einschließlich, auf das Bild beschnitten); leere Kachel oder außerhalb hebt im Modus Neu auf.
 */
export function tileTapAction(
  grid: TileGrid, x: number, y: number, mode: 'replace' | 'add' | 'subtract',
  cel: Uint32Array | undefined, width: number, height: number,
): TileTap {
  const empty = (): TileTap => (mode === 'replace' ? { kind: 'deselect' } : { kind: 'none' });
  if (x < 0 || y < 0 || x >= width || y >= height) return empty();
  const { col, row } = tileAt(grid, x, y);
  const r = clipToImage(tileRect(grid, col, row), width, height)!;
  if (tileIsEmpty(cel, width, height, r)) return empty();
  return { kind: 'select', rect: { x0: r.x, y0: r.y, x1: r.x + r.w - 1, y1: r.y + r.h - 1 } };
}

/** Linke obere Ecke eines Stempels der Größe w×h: Kachelecke unter dem Finger, ohne Raster mittig. */
export function stampOrigin(grid: TileGrid, x: number, y: number, w: number, h: number): { x: number; y: number } {
  if (!grid.on) return { x: x - Math.floor(w / 2), y: y - Math.floor(h / 2) };
  const { col, row } = tileAt(grid, x, y);
  const r = tileRect(grid, col, row);
  return { x: r.x, y: r.y };
}

/** Schlüssel der Kachel unter (x, y), um im Stempelzug jede Kachel nur einmal zu treffen. */
export function tileKey(grid: TileGrid, x: number, y: number): string {
  const { col, row } = tileAt(grid, x, y);
  return `${col},${row}`;
}

/**
 * Kacheln entlang der Strecke (x0, y0) → (x1, y1) in Reihenfolge, je ein Punkt pro Kachel, ohne die Startkachel.
 * Damit überspringt ein schneller Stempelzug (wenige Move-Events) keine Kachel.
 */
export function tilesAlong(grid: TileGrid, x0: number, y0: number, x1: number, y1: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let last = tileKey(grid, x0, y0);
  for (const [x, y] of linePoints(x0, y0, x1, y1)) {
    const k = tileKey(grid, x, y);
    if (k !== last) { out.push([x, y]); last = k; }
  }
  return out;
}
