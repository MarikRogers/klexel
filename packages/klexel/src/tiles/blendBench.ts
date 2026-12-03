import type { PixelDocument } from '../model/Document';
import type { TileGrid } from './grid';
import { benchSource, type BenchLayout } from './bench';
import type { BenchHistory } from './benchHistory';
import type { BlendAxis } from './blend';

/** Die zwei Kacheln einer Naht-Werkbank: A (Platz 0) und B (Platz 1), je w×h */
export interface SeamTiles { a: Uint32Array; b: Uint32Array; w: number; h: number; axis: BlendAxis }

/** Naht-Belegung? 2×1 → right, 1×2 → down; beide Plätze belegt */
function seamAxis(layout: BenchLayout): BlendAxis | null {
  if (layout.slots.length !== 2 || !layout.slots[0] || !layout.slots[1]) return null;
  if (layout.cols === 2 && layout.rows === 1) return 'right';
  if (layout.cols === 1 && layout.rows === 2) return 'down';
  return null;
}

/** Linke obere Ecke von Platz `slot` in der Werkbank */
function slotOrigin(axis: BlendAxis, grid: TileGrid, slot: 0 | 1): [number, number] {
  return slot === 0 ? [0, 0] : axis === 'right' ? [grid.w, 0] : [0, grid.h];
}

function copyOut(cel: Uint32Array | undefined, benchW: number, ox: number, oy: number, w: number, h: number): Uint32Array {
  const out = new Uint32Array(w * h);
  if (cel) for (let y = 0; y < h; y++) out.set(cel.subarray((oy + y) * benchW + ox, (oy + y) * benchW + ox + w), y * w);
  return out;
}

/** A und B aus der aktiven Ebene im aktuellen Frame der Werkbank; null, wenn die Werkbank keine Naht zeigt. */
export function seamTiles(layout: BenchLayout, grid: TileGrid, bench: PixelDocument): SeamTiles | null {
  const axis = seamAxis(layout);
  if (!axis) return null;
  const cel = bench.cel(bench.activeId, bench.currentFrameId);
  const { w, h } = grid;
  const [ax, ay] = slotOrigin(axis, grid, 0), [bx, by] = slotOrigin(axis, grid, 1);
  return { a: copyOut(cel, bench.width, ax, ay, w, h), b: copyOut(cel, bench.width, bx, by, w, h), w, h, axis };
}

/**
 * Vorschau: schreibt das Ergebnis direkt in das Werkbank-Cel (ohne History, ohne Blatt). Verworfen wird sie mit
 * BenchHistory.refill().
 */
export function previewBlend(layout: BenchLayout, grid: TileGrid, bench: PixelDocument, r: { a: Uint32Array; b: Uint32Array }): void {
  const axis = seamAxis(layout);
  if (!axis) return;
  const cel = bench.ensureCel(bench.activeId, bench.currentFrameId);
  const { w, h } = grid;
  ([[0, r.a], [1, r.b]] as const).forEach(([slot, px]) => {
    const [ox, oy] = slotOrigin(axis, grid, slot);
    for (let y = 0; y < h; y++) cel.set(px.subarray(y * w, y * w + w), (oy + y) * bench.width + ox);
  });
  bench.touch(bench.currentFrameId);
}

/**
 * Übernimmt das Ergebnis ins Blatt: über die BenchHistory, ein Undo-Schritt. Pixel ohne Quelle (außerhalb des
 * Bildes) werden übersprungen. false, wenn sich im Blatt nichts ändert (kein Schritt).
 */
export function applyBlend(
  layout: BenchLayout, grid: TileGrid, sheet: PixelDocument, hist: BenchHistory, r: { a: Uint32Array; b: Uint32Array },
): boolean {
  const axis = seamAxis(layout);
  if (!axis || hist.strokeOpen) return false;
  const { w, h } = grid;
  hist.begin();
  ([[0, r.a], [1, r.b]] as const).forEach(([slot, px]) => {
    const [ox, oy] = slotOrigin(axis, grid, slot);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // Nur Pixel mit Quelle: die übrigen blieben sonst bis zum commit in der Werkbank stehen
      if (!benchSource(layout, grid, sheet.width, sheet.height, ox + x, oy + y)) continue;
      hist.set(ox + x, oy + y, px[y * w + x]);
    }
  });
  return hist.commit();
}
