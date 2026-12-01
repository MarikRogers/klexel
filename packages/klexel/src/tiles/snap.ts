import { MAX_IMAGE_SIZE as MAX_SIZE } from '@suite/shared';
import type { Box, HandleId } from '../edit/resizeBox';
import type { TileGrid } from './grid';

/** Magnetische Schwelle in Bildschirmpixeln (unabhängig vom Zoom) */
export const MAGNET_PX = 10;
/** Mindestschwelle in Dokumentpixeln, damit magnetisch auch bei hohem Zoom wirkt */
export const MAGNET_MIN_DOC_PX = 2;

const active = (g: TileGrid) => g.on && g.snap !== 'off';
const threshold = (zoom: number) => Math.max(MAGNET_PX / zoom, MAGNET_MIN_DOC_PX);
/** Nächste Kachellinie zu v auf einer Achse mit Versatz o und Schritt s */
const nearest = (v: number, o: number, s: number) => o + Math.round((v - o) / s) * s;

/** Gerastete Lage einer Kante: die nähere Linie oder null, wenn außerhalb der Schwelle */
function magnetAxis(lo: number, size: number, o: number, s: number, thr: number): number | null {
  const dl = nearest(lo, o, s) - lo;
  const dr = nearest(lo + size, o, s) - (lo + size);
  const d = Math.abs(dr) < Math.abs(dl) ? dr : dl;
  return Math.abs(d) <= thr ? lo + d : null;
}

/**
 * Position eines verschobenen Rechtecks. `raw` liegt an der ungerasteten Wunschposition (darf gebrochen sein).
 * Hart: linke obere Ecke auf einer Kachellinie. Magnetisch: die nähere Kante rastet innerhalb der Schwelle ein.
 */
export function snapMove(raw: Box, g: TileGrid, zoom: number): { x: number; y: number } {
  if (!active(g)) return { x: Math.round(raw.x), y: Math.round(raw.y) };
  if (g.snap === 'hard') return { x: nearest(raw.x, g.ox, g.w), y: nearest(raw.y, g.oy, g.h) };
  const thr = threshold(zoom);
  return {
    x: Math.round(magnetAxis(raw.x, raw.w, g.ox, g.w, thr) ?? raw.x),
    y: Math.round(magnetAxis(raw.y, raw.h, g.oy, g.h, thr) ?? raw.y),
  };
}

export interface PixelRect { x0: number; y0: number; x1: number; y1: number }

function rectAxis(a: number, b: number, o: number, s: number, mode: 'magnet' | 'hard', thr: number): [number, number] {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  if (mode === 'hard') {
    // alle berührten Kacheln ganz abdecken
    return [o + Math.floor((lo - o) / s) * s, o + Math.floor((hi - o) / s) * s + s - 1];
  }
  // Kanten liegen zwischen Pixeln: links bei lo, rechts bei hi + 1
  const nl = nearest(lo, o, s), nr = nearest(hi + 1, o, s);
  const l = Math.abs(nl - lo) <= thr ? nl : lo;
  const r = Math.abs(nr - (hi + 1)) <= thr ? nr : hi + 1;
  return r - l >= 1 ? [l, r - 1] : [lo, hi];
}

/** Aufgezogenes Auswahlrechteck (Pixel einschließlich, Ecken in beliebiger Reihenfolge); Ergebnis geordnet. */
export function snapRect(r: PixelRect, g: TileGrid, zoom: number): PixelRect {
  if (!active(g)) return { x0: Math.min(r.x0, r.x1), y0: Math.min(r.y0, r.y1), x1: Math.max(r.x0, r.x1), y1: Math.max(r.y0, r.y1) };
  const mode = g.snap as 'magnet' | 'hard', thr = threshold(zoom);
  const [x0, x1] = rectAxis(r.x0, r.x1, g.ox, g.w, mode, thr);
  const [y0, y1] = rectAxis(r.y0, r.y1, g.oy, g.h, mode, thr);
  return { x0, y0, x1, y1 };
}

/**
 * Bewegte Kante beim Skalieren. `fixed` ist die Gegenkante, `dir` +1 (Kante rechts/unten) bzw. −1.
 * Liefert die neue Kantenlage oder `v` unverändert, wenn nicht eingerastet werden kann (Größe 1..MAX_SIZE).
 */
function snapEdge(v: number, fixed: number, dir: 1 | -1, o: number, s: number, mode: 'magnet' | 'hard', thr: number): number {
  const ok = (n: number) => dir * (n - fixed) >= 1 && dir * (n - fixed) <= MAX_SIZE;
  let n = nearest(v, o, s);
  if (mode === 'magnet') return Math.abs(n - v) <= thr && ok(n) ? n : v;
  if (dir * (n - fixed) < 1) {
    // Linie auf oder hinter der Gegenkante: erste Linie jenseits davon
    n = dir > 0 ? o + (Math.floor((fixed - o) / s) + 1) * s : o + (Math.ceil((fixed - o) / s) - 1) * s;
  }
  if (dir * (n - fixed) > MAX_SIZE) {
    n = dir > 0 ? o + Math.floor((fixed + MAX_SIZE - o) / s) * s : o + Math.ceil((fixed - MAX_SIZE - o) / s) * s;
  }
  return ok(n) ? n : v;
}

/**
 * Rastet das Ergebnis von `resizeBox` ein. Nur die bewegten Kanten rasten; die Gegenseite bleibt fest.
 * Balken: die bewegte Kante. Ecke hart: beide Kanten (Seitenverhältnis gibt nach).
 * Ecke magnetisch: die Kante, die am nächsten an einer Linie liegt; die andere Achse folgt proportional.
 */
export function snapResize(handle: HandleId, start: Box, box: Box, g: TileGrid, zoom: number): Box {
  if (!active(g)) return box;
  const mode = g.snap as 'magnet' | 'hard', thr = threshold(zoom);
  const east = handle.includes('e'), west = handle.includes('w');
  const south = handle.includes('s'), north = handle.includes('n');
  const left = box.x, right = box.x + box.w, top = box.y, bottom = box.y + box.h;

  // Kante je Achse: [neue Lage, Gegenkante, Richtung] oder null, wenn diese Achse nicht bewegt wird
  const xEdge = east ? snapEdge(right, left, 1, g.ox, g.w, mode, thr) : west ? snapEdge(left, right, -1, g.ox, g.w, mode, thr) : null;
  const yEdge = south ? snapEdge(bottom, top, 1, g.oy, g.h, mode, thr) : north ? snapEdge(top, bottom, -1, g.oy, g.h, mode, thr) : null;
  const withX = (b: Box, e: number): Box => east ? { ...b, w: e - b.x } : { ...b, x: e, w: b.x + b.w - e };
  const withY = (b: Box, e: number): Box => south ? { ...b, h: e - b.y } : { ...b, y: e, h: b.y + b.h - e };

  const isCorner = handle.length === 2;
  if (!isCorner || mode === 'hard') {
    let out = box;
    if (xEdge !== null) out = withX(out, xEdge);
    if (yEdge !== null) out = withY(out, yEdge);
    return out;
  }

  // Ecke, magnetisch: die Kante, die am nächsten an einer Linie liegt, rastet; die andere Achse folgt proportional
  const dX = xEdge === null ? Infinity : Math.abs(xEdge - (east ? right : left));
  const dY = yEdge === null ? Infinity : Math.abs(yEdge - (south ? bottom : top));
  const snapsX = xEdge !== null && xEdge !== (east ? right : left);
  const snapsY = yEdge !== null && yEdge !== (south ? bottom : top);
  if (snapsX && (!snapsY || dX <= dY)) {
    const nb = withX(box, xEdge!);
    const h = Math.round(start.h * nb.w / start.w);
    if (h < 1 || h > MAX_SIZE) return box;
    return { ...nb, h, y: south ? box.y : bottom - h };
  }
  if (snapsY) {
    const nb = withY(box, yEdge!);
    const w = Math.round(start.w * nb.h / start.h);
    if (w < 1 || w > MAX_SIZE) return box;
    return { ...nb, w, x: east ? box.x : right - w };
  }
  return box;
}
