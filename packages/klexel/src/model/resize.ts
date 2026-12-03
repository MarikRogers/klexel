// Direkt aus shared statt aus Document (Document wird dieses Modul für resizeTo importieren)
import { MAX_IMAGE_SIZE as MAX_SIZE } from '@suite/shared';
import type { TileGrid } from '../tiles/grid';

/** Kopiert ein Cel in eine neue Größe, Anker oben links: rechts/unten abschneiden bzw. transparent erweitern. */
export function resizeCel(cel: Uint32Array, w0: number, h0: number, w1: number, h1: number): Uint32Array {
  if (cel.length !== w0 * h0) throw new RangeError('Cel passt nicht zur Größe');
  const out = new Uint32Array(w1 * h1);
  const w = Math.min(w0, w1), h = Math.min(h0, h1);
  for (let y = 0; y < h; y++) out.set(cel.subarray(y * w0, y * w0 + w), y * w1);
  return out;
}

const isCount = (n: number) => Number.isInteger(n) && n >= 1;

/** Gesamtgröße eines Tilesets aus Kachelgröße und Anzahl; null bei ungültigen Zahlen oder über MAX_SIZE. */
export function tilesetSize(tileW: number, tileH: number, cols: number, rows: number): { width: number; height: number } | null {
  if (![tileW, tileH, cols, rows].every(isCount)) return null;
  const width = tileW * cols, height = tileH * rows;
  return width <= MAX_SIZE && height <= MAX_SIZE ? { width, height } : null;
}

export interface NewImageInputs { w: string; h: string; tw: string; th: string; cols: string; rows: string }
export interface NewImage { width: number; height: number; tile?: { w: number; h: number } }

/** Felder des Dialogs „Neu“ → Größe (und Kachel bei Tileset); null bei ungültiger Eingabe. Nur ganze Zahlen 1..MAX_SIZE. */
export function newImageFromInputs(tileset: boolean, v: NewImageInputs): NewImage | null {
  const num = (s: string) => {
    const t = s.trim();
    if (!/^\d+$/.test(t)) return NaN;
    const n = Number(t);
    return n >= 1 && n <= MAX_SIZE ? n : NaN;
  };
  if (!tileset) {
    const width = num(v.w), height = num(v.h);
    return Number.isNaN(width) || Number.isNaN(height) ? null : { width, height };
  }
  const tw = num(v.tw), th = num(v.th);
  const s = tilesetSize(tw, th, num(v.cols), num(v.rows));
  return s ? { ...s, tile: { w: tw, h: th } } : null;
}

/** Anzahl Kacheln, die die Länge abdecken (aufgerundet), aber höchstens so viele, wie in MAX_SIZE passen. */
function countFor(length: number, tile: number): number {
  const up = Math.ceil(length / tile);
  return Math.max(1, up * tile <= MAX_SIZE ? up : Math.floor(MAX_SIZE / tile));
}

/** Vorbelegung des Dialogs bei „Leinwand ändern“: aktuelle Größe, Kachelgröße des Rasters, Tileset an, wenn das Raster an ist. */
export function resizeDefaults(width: number, height: number, grid: TileGrid): {
  tileset: boolean; w: number; h: number; tw: number; th: number; cols: number; rows: number;
} {
  // Auch bei Raster aus die zuletzt eingestellte Kachelgröße (Standard 16)
  const tw = grid.w, th = grid.h;
  return { tileset: grid.on, w: width, h: height, tw, th, cols: countFor(width, tw), rows: countFor(height, th) };
}

/**
 * Hinweiszeile unter den Feldern des Dialogs „Neu“. `resize` = Leinwand des offenen Projekts ändern (`cur` = jetzige Größe).
 * `ok` = der Button darf gedrückt werden.
 */
export function newImageHint(img: NewImage | null, resize: boolean, cur: { width: number; height: number }): { text: string; ok: boolean; warn: boolean } {
  if (!img) return { text: `Nur ganze Zahlen; Gesamtgröße höchstens ${MAX_SIZE} × ${MAX_SIZE}`, ok: false, warn: true };
  const size = `${img.width} × ${img.height}`;
  const total = img.tile ? `Gesamt ${size}` : size;
  if (!resize) return { text: total, ok: true, warn: false };
  const right = img.width < cur.width, down = img.height < cur.height;
  if (right || down) {
    const where = right && down ? 'rechts und unten' : right ? 'rechts' : 'unten';
    return { text: `${total} – Inhalt ${where} wird abgeschnitten`, ok: true, warn: true };
  }
  if (img.width === cur.width && img.height === cur.height) {
    // Gleiche Größe: nur mit Tileset sinnvoll (setzt das Raster)
    return img.tile ? { text: `${total} – gleiche Größe, nur das Kachel-Raster wird gesetzt`, ok: true, warn: false }
      : { text: `${size} – gleiche Größe, keine Änderung`, ok: false, warn: false };
  }
  return { text: total, ok: true, warn: false };
}
