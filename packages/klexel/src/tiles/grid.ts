// Direkt aus shared statt aus Document, weil Document dieses Modul importiert
import { MAX_IMAGE_SIZE as MAX_SIZE } from '@suite/shared';
import type { Box } from '../edit/resizeBox';

export type SnapMode = 'off' | 'magnet' | 'hard';

/** Kachel-Raster eines Projekts: Linien auf ox + k·w bzw. oy + k·h (Dokumentpixel). */
export interface TileGrid {
  on: boolean;
  w: number;
  h: number;
  /** Versatz, normalisiert auf 0..w−1 bzw. 0..h−1 */
  ox: number;
  oy: number;
  snap: SnapMode;
}

export const DEFAULT_TILE_GRID: Readonly<TileGrid> = Object.freeze({ on: false, w: 16, h: 16, ox: 0, oy: 0, snap: 'hard' });
export const TILE_PRESETS: readonly number[] = [8, 16, 32];
/** Kleinste Kachelseite in Bildschirmpixeln, ab der die Linien gezeichnet werden */
export const MIN_VISIBLE_TILE_PX = 4;

const SNAP_MODES: readonly string[] = ['off', 'magnet', 'hard'];

const isSize = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_SIZE;
const mod = (a: number, m: number) => ((a % m) + m) % m;

/** Prüft gespeicherte bzw. eingegebene Werte; liefert eine normalisierte Kopie oder null. */
export function parseTileGrid(raw: unknown): TileGrid | null {
  if (!raw || typeof raw !== 'object') return null;
  const { on, w, h, ox, oy, snap } = raw as Record<string, unknown>;
  if (typeof on !== 'boolean' || !isSize(w) || !isSize(h)) return null;
  if (!Number.isInteger(ox) || !Number.isInteger(oy)) return null;
  if (typeof snap !== 'string' || !SNAP_MODES.includes(snap)) return null;
  return { on, w, h, ox: mod(ox as number, w) + 0, oy: mod(oy as number, h) + 0, snap: snap as SnapMode };
}

/** Kachel (Spalte, Zeile) unter einem Dokumentpixel; auch für Koordinaten außerhalb des Bildes. */
export function tileAt(g: TileGrid, x: number, y: number): { col: number; row: number } {
  return { col: Math.floor((x - g.ox) / g.w), row: Math.floor((y - g.oy) / g.h) };
}

/** Rechteck einer Kachel in Dokumentpixeln, nicht auf das Bild beschnitten. */
export function tileRect(g: TileGrid, col: number, row: number): Box {
  return { x: g.ox + col * g.w, y: g.oy + row * g.h, w: g.w, h: g.h };
}

function linesIn(offset: number, step: number, size: number): number[] {
  const out: number[] = [];
  for (let v = offset; v <= size; v += step) out.push(v);
  return out;
}

/** Senkrechte (xs) und waagrechte (ys) Kachellinien innerhalb von 0..width bzw. 0..height. */
export function gridLines(g: TileGrid, width: number, height: number): { xs: number[]; ys: number[] } {
  return { xs: linesIn(g.ox, g.w, width), ys: linesIn(g.oy, g.h, height) };
}

/** Linien nur zeichnen, wenn das Raster an ist und Kacheln auf dem Bildschirm nicht zu klein sind. */
export function gridVisible(g: TileGrid, zoom: number): boolean {
  return g.on && Math.min(g.w, g.h) * zoom >= MIN_VISIBLE_TILE_PX;
}
