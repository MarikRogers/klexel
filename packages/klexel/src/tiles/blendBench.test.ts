import { describe, it, expect } from 'vitest';
import { seamTiles, previewBlend, applyBlend } from './blendBench';
import { blendSeam } from './blend';
import { BenchHistory } from './benchHistory';
import { seamLayout, wrapLayout, benchSize, fillBench, type BenchLayout, type TileRef } from './bench';
import { DEFAULT_TILE_GRID, type TileGrid } from './grid';
import { PixelDocument } from '../model/Document';
import { History } from '../model/History';

const R = 0xff0000ff, G = 0x00ff00ff;
const grid = (p: Partial<TileGrid> = {}): TileGrid => ({ ...DEFAULT_TILE_GRID, on: true, w: 4, h: 4, ...p });

/** Blatt w×h; Kachel (tx,ty) einfarbig */
function sheetWith(w: number, h: number, g: TileGrid, fills: Array<[TileRef, number]>): PixelDocument {
  const d = new PixelDocument(w, h);
  const cel = d.ensureCel(d.activeId, d.currentFrameId);
  for (const [t, c] of fills) for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const sx = t.tx * g.w + x, sy = t.ty * g.h + y;
    if (sx < w && sy < h) cel[sy * w + sx] = c;
  }
  return d;
}

function open(sheet: PixelDocument, layout: BenchLayout, g = grid()) {
  const sheetHistory = new History(sheet);
  const size = benchSize(layout, g);
  const bench = new PixelDocument(size.width, size.height);
  fillBench(layout, g, sheet, bench);
  return { sheetHistory, bench, bh: new BenchHistory(bench, sheet, sheetHistory, layout, g), g };
}
const sheetPx = (d: PixelDocument) => Array.from(d.cel(d.activeId, d.currentFrameId) ?? []);
const count = (d: PixelDocument, c: number) => sheetPx(d).filter(v => v === c).length;
// Rauschen mit Breite 2: in beiden Kacheln ändern sich Pixel (für Seed 1 geprüft, siehe Test unten)
const blend = (t: NonNullable<ReturnType<typeof seamTiles>>, sides: 'both' | 'a' | 'b' = 'both') =>
  blendSeam(t.a, t.b, t.w, t.h, t.axis, { width: 2, pattern: 'noise', seed: 1, sides });
/** Kachel (tx,ty) eines Dokuments als Array (aktive Ebene, aktueller Frame) */
function tileOf(d: PixelDocument, ox: number, oy: number, w = 4, h = 4): number[] {
  const out: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push(d.cel(d.activeId, d.currentFrameId)?.[(oy + y) * d.width + ox + x] ?? 0);
  return out;
}

describe('seamTiles', () => {
  it('liest A und B mit Achse; nicht benachbarte Quellen', () => {
    const sheet = sheetWith(12, 8, grid(), [[{ tx: 0, ty: 0 }, R], [{ tx: 2, ty: 1 }, G]]);
    const { bench, g } = open(sheet, seamLayout({ tx: 0, ty: 0 }, { tx: 2, ty: 1 }, 'down'));
    const t = seamTiles(seamLayout({ tx: 0, ty: 0 }, { tx: 2, ty: 1 }, 'down'), g, bench)!;
    expect(t.axis).toBe('down');
    expect([...new Set(t.a)]).toEqual([R]);
    expect([...new Set(t.b)]).toEqual([G]);
  });
  it('null bei Wrap oder leerem Platz', () => {
    const sheet = sheetWith(8, 8, grid(), []);
    const { bench, g } = open(sheet, wrapLayout({ tx: 0, ty: 0 }));
    expect(seamTiles(wrapLayout({ tx: 0, ty: 0 }), g, bench)).toBeNull();
    expect(seamTiles({ cols: 2, rows: 1, slots: [{ tx: 0, ty: 0 }, null] }, g, bench)).toBeNull();
  });
});

describe('previewBlend / applyBlend', () => {
  const layout = seamLayout({ tx: 0, ty: 0 }, { tx: 2, ty: 1 }, 'right');
  const setup = () => {
    const sheet = sheetWith(12, 8, grid(), [[{ tx: 0, ty: 0 }, R], [{ tx: 2, ty: 1 }, G]]);
    return { sheet, ...open(sheet, layout) };
  };

  it('Vorschau ändert nur die Werkbank: Blatt und History bleiben, refill stellt her', () => {
    const { sheet, bench, bh, sheetHistory, g } = setup();
    const before = sheetPx(sheet), benchBefore = Array.from(bench.cel(bench.activeId, bench.currentFrameId)!);
    const t0 = seamTiles(layout, g, bench)!;
    previewBlend(layout, g, bench, blend(t0));
    expect(sheetPx(sheet)).toEqual(before);
    expect(sheetHistory.canUndo).toBe(false);
    const r = blend(t0);
    expect(tileOf(bench, 0, 0)).toEqual(Array.from(r.a));
    expect(tileOf(bench, 4, 0)).toEqual(Array.from(r.b));
    bh.refill();
    expect(Array.from(bench.cel(bench.activeId, bench.currentFrameId)!)).toEqual(benchBefore);
  });

  it('Vorschau ist im Gesamtbild sichtbar (Composite-Cache verworfen)', () => {
    const { bench, g } = setup();
    bench.composite(); // Cache füllen
    const r = blend(seamTiles(layout, g, bench)!);
    previewBlend(layout, g, bench, r);
    const i = r.a.findIndex(v => v === G); // ein A-Pixel, das B genommen hat
    expect(i).toBeGreaterThanOrEqual(0);
    expect(bench.getComposite(i % 4, Math.floor(i / 4))).toBe(G);
  });

  it('Übernehmen: beide Quellen geändert (nicht benachbart), ein Undo-Schritt, Undo stellt her', () => {
    const { sheet, bench, bh, sheetHistory, g } = setup();
    const before = sheetPx(sheet);
    const r = blend(seamTiles(layout, g, bench)!);
    previewBlend(layout, g, bench, r);
    expect(applyBlend(layout, g, sheet, bh, r)).toBe(true);
    expect(r.a.some(v => v === G) && r.b.some(v => v === R)).toBe(true); // in beiden Kacheln gemischt
    expect(tileOf(sheet, 0, 0)).toEqual(Array.from(r.a)); // Kachel (0,0)
    expect(tileOf(sheet, 8, 4)).toEqual(Array.from(r.b)); // Kachel (2,1)
    expect(count(sheet, R) + count(sheet, G)).toBe(32);   // sonst nichts geschrieben
    expect(tileOf(bench, 0, 0)).toEqual(Array.from(r.a)); // Werkbank neu gefüllt
    expect(sheetHistory.undo()).toBe(true);
    expect(sheetPx(sheet)).toEqual(before);
    expect(sheetHistory.canUndo).toBe(false);
  });

  it('nur B: Quelle A im Blatt bitgleich', () => {
    const { sheet, bench, bh, g } = setup();
    const r = blend(seamTiles(layout, g, bench)!, 'b');
    applyBlend(layout, g, sheet, bh, r);
    expect(count(sheet, R)).toBeGreaterThan(16); // R in B gewandert
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) expect(sheet.getComposite(x, y)).toBe(R);
  });

  it('angeschnittene Randkachel: Pixel außerhalb des Bildes landen nicht im Blatt', () => {
    // Blatt 10×8: Kachel (2,0) ist nur 2 px breit
    const sheet = sheetWith(10, 8, grid(), [[{ tx: 0, ty: 0 }, R], [{ tx: 2, ty: 0 }, G]]);
    const l = seamLayout({ tx: 2, ty: 0 }, { tx: 0, ty: 0 }, 'right'); // A = angeschnitten
    const { bench, bh, sheetHistory, g } = open(sheet, l);
    const r = blend(seamTiles(l, g, bench)!);
    expect(() => applyBlend(l, g, sheet, bh, r)).not.toThrow();
    expect(sheetPx(sheet).length).toBe(80);
    expect(sheetHistory.canUndo).toBe(true);
    // Werkbank: Spalten 2,3 von A haben keine Quelle → nach commit wieder leer
    expect(bench.getComposite(3, 0)).toBe(0);
  });

  it('nichts geändert → false, kein Schritt', () => {
    const sheet = sheetWith(12, 8, grid(), [[{ tx: 0, ty: 0 }, R], [{ tx: 2, ty: 1 }, R]]);
    const { bench, bh, sheetHistory, g } = open(sheet, layout);
    expect(applyBlend(layout, g, sheet, bh, blend(seamTiles(layout, g, bench)!))).toBe(false);
    expect(sheetHistory.canUndo).toBe(false);
  });

  it('Naht mit sich selbst: kein Fehler, kein Schritt (Ergebnis = Eingabe)', () => {
    const sheet = sheetWith(8, 8, grid(), [[{ tx: 0, ty: 0 }, R]]);
    const cel = sheet.cel(1, 1)!; cel[0] = G; // Kachel nicht einfarbig
    const l = seamLayout({ tx: 0, ty: 0 }, { tx: 0, ty: 0 }, 'right');
    const { bench, bh, sheetHistory, g } = open(sheet, l);
    const t = seamTiles(l, g, bench)!;
    const r = blendSeam(t.a, t.b, 4, 4, 'right', { width: 2, pattern: 'noise', seed: 3, sides: 'both' });
    // A = B: jedes Ergebnis-Pixel ist A[i] oder B[i], also gleich der Eingabe → nichts geändert
    expect(applyBlend(l, g, sheet, bh, r)).toBe(false);
    expect(sheetHistory.canUndo).toBe(false);
    expect(sheet.getComposite(0, 0)).toBe(G);
  });
});
