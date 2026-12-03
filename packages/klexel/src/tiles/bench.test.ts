import { describe, it, expect } from 'vitest';
import {
  wrapLayout, neighborLayout, seamLayout, benchSize, benchSource, sameSource, fillBench, benchFits, selectedTile, emptyRects, pickerTile, slotAt, pickerScale, tileUnder, tileSelectRect,
  type BenchLayout,
} from './bench';
import { DEFAULT_TILE_GRID, type TileGrid } from './grid';
import { PixelDocument } from '../model/Document';

const grid = (p: Partial<TileGrid> = {}): TileGrid => ({ ...DEFAULT_TILE_GRID, on: true, w: 4, h: 4, ...p });

describe('Belegungen', () => {
  it('wrapLayout: 3×3 mit derselben Kachel', () => {
    const l = wrapLayout({ tx: 1, ty: 2 });
    expect(l.cols).toBe(3); expect(l.rows).toBe(3);
    expect(l.slots).toHaveLength(9);
    for (const s of l.slots) expect(s).toEqual({ tx: 1, ty: 2 });
  });

  it('neighborLayout: echte Nachbarn, außerhalb des Bildes leer', () => {
    // 10×8 Bild, 4er-Kacheln: Spalten 0..2 (2 angeschnitten), Zeilen 0..1
    const l = neighborLayout(grid(), { tx: 0, ty: 0 }, 10, 8);
    expect(l.slots).toEqual([
      null, null, null,
      null, { tx: 0, ty: 0 }, { tx: 1, ty: 0 },
      null, { tx: 0, ty: 1 }, { tx: 1, ty: 1 },
    ]);
    const r = neighborLayout(grid(), { tx: 2, ty: 1 }, 10, 8);
    // Spalte 3 läge ganz außerhalb, Zeile 2 ebenso
    expect(r.slots).toEqual([
      { tx: 1, ty: 0 }, { tx: 2, ty: 0 }, null,
      { tx: 1, ty: 1 }, { tx: 2, ty: 1 }, null,
      null, null, null,
    ]);
  });

  it('neighborLayout mit Versatz: angeschnittene Kachel links oben zählt als Nachbar', () => {
    const l = neighborLayout(grid({ ox: 2, oy: 2 }), { tx: 0, ty: 0 }, 10, 10);
    expect(l.slots[0]).toEqual({ tx: -1, ty: -1 });
    expect(l.slots[4]).toEqual({ tx: 0, ty: 0 });
  });

  it('seamLayout: rechts 2×1, unten 1×2', () => {
    const a = { tx: 0, ty: 0 }, b = { tx: 5, ty: 3 };
    expect(seamLayout(a, b, 'right')).toEqual({ cols: 2, rows: 1, slots: [a, b] });
    expect(seamLayout(a, b, 'down')).toEqual({ cols: 1, rows: 2, slots: [a, b] });
  });

  it('benchSize', () => {
    expect(benchSize(wrapLayout({ tx: 0, ty: 0 }), grid({ w: 8, h: 6 }))).toEqual({ width: 24, height: 18 });
    expect(benchSize(seamLayout({ tx: 0, ty: 0 }, { tx: 1, ty: 0 }, 'down'), grid({ w: 8, h: 6 }))).toEqual({ width: 8, height: 12 });
  });
});

describe('benchSource', () => {
  const g = grid();
  it('bildet Werkbank-Pixel auf das Blatt ab, auch für nicht benachbarte Quellen', () => {
    const l = seamLayout({ tx: 0, ty: 0 }, { tx: 2, ty: 1 }, 'right');
    expect(benchSource(l, g, 12, 8, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(benchSource(l, g, 12, 8, 3, 2)).toEqual({ x: 3, y: 2 });
    expect(benchSource(l, g, 12, 8, 4, 0)).toEqual({ x: 8, y: 4 });
    expect(benchSource(l, g, 12, 8, 7, 3)).toEqual({ x: 11, y: 7 });
  });

  it('beachtet den Versatz', () => {
    const l = wrapLayout({ tx: 0, ty: 0 });
    expect(benchSource(l, grid({ ox: 1, oy: 2 }), 12, 12, 0, 0)).toEqual({ x: 1, y: 2 });
    expect(benchSource(l, grid({ ox: 1, oy: 2 }), 12, 12, 5, 6)).toEqual({ x: 2, y: 4 });
  });

  it('null für leere Plätze, außerhalb des Bildes und außerhalb der Werkbank', () => {
    const l: BenchLayout = { cols: 2, rows: 1, slots: [{ tx: 2, ty: 0 }, null] };
    // Kachel 2 ist bei Breite 10 angeschnitten: x 8..9
    expect(benchSource(l, g, 10, 8, 1, 0)).toEqual({ x: 9, y: 0 });
    expect(benchSource(l, g, 10, 8, 2, 0)).toBeNull();
    expect(benchSource(l, g, 10, 8, 4, 0)).toBeNull(); // leerer Platz
    expect(benchSource(l, g, 10, 8, -1, 0)).toBeNull();
    expect(benchSource(l, g, 10, 8, 8, 0)).toBeNull();
    expect(benchSource(l, g, 10, 8, 0, 4)).toBeNull();
  });
});

describe('sameSource', () => {
  it('Wrap: neun Positionen für ein Blatt-Pixel', () => {
    const pos = sameSource(wrapLayout({ tx: 1, ty: 0 }), grid(), 12, 8, 5, 2);
    expect(pos).toHaveLength(9);
    expect(pos).toContainEqual([1, 2]);
    expect(pos).toContainEqual([9, 10]);
    expect(pos).toContainEqual([5, 6]);
  });

  it('Naht: nur der Platz mit dieser Quelle; fremde Pixel liefern nichts', () => {
    const l = seamLayout({ tx: 0, ty: 0 }, { tx: 2, ty: 1 }, 'right');
    expect(sameSource(l, grid(), 12, 8, 9, 5)).toEqual([[5, 1]]);
    expect(sameSource(l, grid(), 12, 8, 5, 1)).toEqual([]);
  });

  it('jede Position bildet wieder auf das Blatt-Pixel ab', () => {
    const l = neighborLayout(grid({ ox: 1 }), { tx: 1, ty: 0 }, 12, 8);
    for (const [bx, by] of sameSource(l, grid({ ox: 1 }), 12, 8, 6, 3)) {
      expect(benchSource(l, grid({ ox: 1 }), 12, 8, bx, by)).toEqual({ x: 6, y: 3 });
    }
  });
});

describe('fillBench', () => {
  function sheetWithTwoLayers(): PixelDocument {
    const d = new PixelDocument(8, 4);
    d.insertLayer(d.createLayer(), 1);
    const [l1, l2] = d.layers;
    l1.name = 'unten'; l2.name = 'oben';
    l2.visible = false; l2.opacity = 40; l2.locked = true;
    d.ensureCel(l1.id, 1)[0] = 0xff0000ff; // Kachel 0
    d.ensureCel(l1.id, 1)[4] = 0x00ff00ff; // Kachel 1
    d.ensureCel(l2.id, 1)[5] = 0x0000ffff;
    d.activeId = l2.id;
    return d;
  }

  it('übernimmt Ebenen samt Eigenschaften und die aktive Ebene', () => {
    const sheet = sheetWithTwoLayers();
    const l = seamLayout({ tx: 1, ty: 0 }, { tx: 0, ty: 0 }, 'right');
    const g = grid();
    const bench = new PixelDocument(8, 4);
    fillBench(l, g, sheet, bench);
    expect(bench.layers.map(x => x.id)).toEqual(sheet.layers.map(x => x.id));
    expect(bench.layers.map(x => [x.name, x.visible, x.locked, x.opacity]))
      .toEqual(sheet.layers.map(x => [x.name, x.visible, x.locked, x.opacity]));
    expect(bench.activeId).toBe(sheet.activeId);
    const [b1, b2] = bench.layers;
    const c1 = bench.cel(b1.id, bench.currentFrameId)!, c2 = bench.cel(b2.id, bench.currentFrameId)!;
    expect(c1[0]).toBe(0x00ff00ff); // Kachel 1 im linken Platz
    expect(c1[4]).toBe(0xff0000ff); // Kachel 0 im rechten Platz
    expect(c2[1]).toBe(0x0000ffff);
    expect(bench.drawBlockReason()).toBe('locked'); // gesperrt hat Vorrang vor ausgeblendet
  });

  it('nimmt den aktuellen Frame des Blatts', () => {
    const sheet = new PixelDocument(4, 4);
    const f2 = sheet.createFrame(); sheet.insertFrame(f2, 1);
    sheet.ensureCel(1, 1)[0] = 0x111111ff;
    sheet.ensureCel(1, f2.id)[0] = 0x222222ff;
    sheet.currentFrameId = f2.id;
    const bench = new PixelDocument(12, 12);
    fillBench(wrapLayout({ tx: 0, ty: 0 }), grid(), sheet, bench);
    expect(bench.getComposite(0, 0)).toBe(0x222222ff);
    expect(bench.getComposite(8, 8)).toBe(0x222222ff);
  });

  it('leere Plätze und Pixel außerhalb des Bildes sind transparent; Neufüllen überschreibt alte Werkbank-Pixel', () => {
    const sheet = new PixelDocument(6, 4); // Kachel 1 angeschnitten: x 4..5
    sheet.ensureCel(1, 1).fill(0xabcdefff);
    const l: BenchLayout = { cols: 2, rows: 1, slots: [{ tx: 1, ty: 0 }, null] };
    const bench = new PixelDocument(8, 4);
    bench.ensureCel(1, 1).fill(0x123456ff);
    fillBench(l, grid(), sheet, bench);
    expect(bench.getComposite(1, 0)).toBe(0xabcdefff);
    expect(bench.getComposite(2, 0)).toBe(0);
    expect(bench.getComposite(5, 0)).toBe(0);
  });

  it('wirft, wenn die Werkbank nicht die passende Größe hat', () => {
    expect(() => fillBench(wrapLayout({ tx: 0, ty: 0 }), grid(), new PixelDocument(4, 4), new PixelDocument(4, 4))).toThrow();
  });
});

describe('benchFits', () => {
  const g = grid({ w: 16, h: 16 });
  it('3×3 bei Zoom 2: 96 × 96', () => {
    expect(benchFits(wrapLayout({ tx: 0, ty: 0 }), g, 96, 96, 2)).toBe(true);
    expect(benchFits(wrapLayout({ tx: 0, ty: 0 }), g, 95, 200, 2)).toBe(false);
    expect(benchFits(wrapLayout({ tx: 0, ty: 0 }), g, 200, 95, 2)).toBe(false);
  });
  it('Naht 2×1 bei Zoom 1', () => {
    expect(benchFits(seamLayout({ tx: 0, ty: 0 }, { tx: 1, ty: 0 }, 'right'), grid({ w: 128, h: 128 }), 256, 128, 1)).toBe(true);
  });
});

describe('selectedTile', () => {
  const g = grid();
  it('Auswahl genau einer Kachel', () => {
    expect(selectedTile(g, { x: 4, y: 0, w: 4, h: 4 }, 12, 8)).toEqual({ tx: 1, ty: 0 });
  });
  it('angeschnittene Randkachel', () => {
    expect(selectedTile(g, { x: 8, y: 4, w: 2, h: 4 }, 10, 8)).toEqual({ tx: 2, ty: 1 });
  });
  it('mit Versatz', () => {
    expect(selectedTile(grid({ ox: 1, oy: 1 }), { x: 0, y: 0, w: 1, h: 1 }, 10, 8)).toEqual({ tx: -1, ty: -1 });
    expect(selectedTile(grid({ ox: 1, oy: 1 }), { x: 1, y: 1, w: 4, h: 4 }, 10, 8)).toEqual({ tx: 0, ty: 0 });
  });
  it('null bei kleinerem, größerem oder verschobenem Rechteck und ohne Auswahl', () => {
    expect(selectedTile(g, { x: 4, y: 0, w: 3, h: 4 }, 12, 8)).toBeNull();
    expect(selectedTile(g, { x: 4, y: 0, w: 8, h: 4 }, 12, 8)).toBeNull();
    expect(selectedTile(g, { x: 5, y: 0, w: 4, h: 4 }, 12, 8)).toBeNull();
    expect(selectedTile(g, null, 12, 8)).toBeNull();
  });
});

describe('emptyRects', () => {
  const g = grid();
  it('leerer Platz: das ganze Platzrechteck', () => {
    const l: BenchLayout = { cols: 2, rows: 1, slots: [{ tx: 0, ty: 0 }, null] };
    expect(emptyRects(l, g, 12, 8)).toEqual([{ x: 4, y: 0, w: 4, h: 4 }]);
  });
  it('volle Kacheln: nichts', () => {
    expect(emptyRects(wrapLayout({ tx: 1, ty: 1 }), g, 12, 8)).toEqual([]);
  });
  it('angeschnittene Randkachel rechts unten: Streifen rechts und unten', () => {
    // Kachel (2,1) bei 10×6: x 8..9, y 4..5 sichtbar
    const l = seamLayout({ tx: 0, ty: 0 }, { tx: 2, ty: 1 }, 'right');
    expect(emptyRects(l, g, 10, 6)).toEqual([
      { x: 4, y: 2, w: 4, h: 2 },
      { x: 6, y: 0, w: 2, h: 2 },
    ]);
  });
  it('angeschnittene Kachel links oben durch Versatz', () => {
    // ox = oy = 1: Kachel (-1,-1) liegt bei x,y -3..0, sichtbar nur das Pixel (0,0) → rechts unten im Platz
    const l: BenchLayout = { cols: 1, rows: 1, slots: [{ tx: -1, ty: -1 }] };
    expect(emptyRects(l, grid({ ox: 1, oy: 1 }), 10, 10)).toEqual([
      { x: 0, y: 0, w: 4, h: 3 },
      { x: 0, y: 3, w: 3, h: 1 },
    ]);
  });
  it('Kachel ganz außerhalb des Bildes: ganzer Platz', () => {
    const l: BenchLayout = { cols: 1, rows: 1, slots: [{ tx: 9, ty: 0 }] };
    expect(emptyRects(l, g, 10, 6)).toEqual([{ x: 0, y: 0, w: 4, h: 4 }]);
  });
  it('jedes Pixel ohne Quelle liegt in genau einem Rechteck, jedes mit Quelle in keinem', () => {
    const l = neighborLayout(grid({ ox: 2, oy: 1 }), { tx: 0, ty: 0 }, 9, 7);
    const rects = emptyRects(l, grid({ ox: 2, oy: 1 }), 9, 7);
    for (let by = 0; by < 12; by++) for (let bx = 0; bx < 12; bx++) {
      const n = rects.filter(r => bx >= r.x && bx < r.x + r.w && by >= r.y && by < r.y + r.h).length;
      expect(n).toBe(benchSource(l, grid({ ox: 2, oy: 1 }), 9, 7, bx, by) ? 0 : 1);
    }
  });
});

describe('pickerTile', () => {
  const g = grid();
  it('Tipp-Koordinate im skalierten Mini-Blatt → Kachel', () => {
    expect(pickerTile(g, 12, 8, 3, 0, 0)).toEqual({ tx: 0, ty: 0 });
    expect(pickerTile(g, 12, 8, 3, 11.9, 0)).toEqual({ tx: 0, ty: 0 }); // Pixel 3
    expect(pickerTile(g, 12, 8, 3, 12, 0)).toEqual({ tx: 1, ty: 0 }); // Pixel 4
    expect(pickerTile(g, 12, 8, 3, 35.9, 23.9)).toEqual({ tx: 2, ty: 1 });
  });
  it('mit Versatz: angeschnittene Kachel links oben', () => {
    expect(pickerTile(grid({ ox: 2 }), 12, 8, 1, 1, 0)).toEqual({ tx: -1, ty: 0 });
  });
  it('außerhalb des Bildes: null', () => {
    expect(pickerTile(g, 12, 8, 3, -0.1, 0)).toBeNull();
    expect(pickerTile(g, 12, 8, 3, 36, 0)).toBeNull();
    expect(pickerTile(g, 12, 8, 3, 0, 24)).toBeNull();
  });
});

describe('pickerScale', () => {
  it('größte ganze Zahl, die passt, mindestens 1', () => {
    expect(pickerScale(64, 32, 300, 300)).toBe(4);
    expect(pickerScale(64, 32, 255, 300)).toBe(3);
    expect(pickerScale(128, 128, 100, 100)).toBe(1);
    expect(pickerScale(16, 16, 1000, 40)).toBe(2);
  });
});

describe('slotAt', () => {
  const g = grid();
  it('Werkbank-Pixel → Platzindex', () => {
    const l = wrapLayout({ tx: 0, ty: 0 });
    expect(slotAt(l, g, 0, 0)).toBe(0);
    expect(slotAt(l, g, 4, 4)).toBe(4);
    expect(slotAt(l, g, 11, 4)).toBe(5);
    expect(slotAt(l, g, 3, 11)).toBe(6);
  });
  it('außerhalb der Werkbank: null', () => {
    const l = seamLayout({ tx: 0, ty: 0 }, { tx: 1, ty: 0 }, 'right');
    expect(slotAt(l, g, 7, 3)).toBe(1);
    expect(slotAt(l, g, 8, 0)).toBeNull();
    expect(slotAt(l, g, 0, 4)).toBeNull();
    expect(slotAt(l, g, -1, 0)).toBeNull();
  });
});

describe('tileUnder', () => {
  it('Kachel unter einem Bildpixel, auch mit Versatz', () => {
    expect(tileUnder(grid(), 5, 6, 12, 8)).toEqual({ tx: 1, ty: 1 });
    expect(tileUnder(grid({ ox: 2, oy: 1 }), 1, 0, 12, 8)).toEqual({ tx: -1, ty: -1 });
  });
  it('außerhalb des Bildes: null', () => {
    expect(tileUnder(grid(), -1, 0, 12, 8)).toBeNull();
    expect(tileUnder(grid(), 12, 0, 12, 8)).toBeNull();
    expect(tileUnder(grid(), 0, 8, 12, 8)).toBeNull();
  });
});

describe('tileSelectRect', () => {
  it('einschließliches Rechteck der Kachel, auf das Bild beschnitten', () => {
    expect(tileSelectRect(grid(), { tx: 1, ty: 0 }, 12, 8)).toEqual({ x0: 4, y0: 0, x1: 7, y1: 3 });
    expect(tileSelectRect(grid(), { tx: 2, ty: 1 }, 10, 6)).toEqual({ x0: 8, y0: 4, x1: 9, y1: 5 });
    expect(tileSelectRect(grid({ ox: 1, oy: 1 }), { tx: -1, ty: -1 }, 10, 6)).toEqual({ x0: 0, y0: 0, x1: 0, y1: 0 });
  });
  it('Kachel ganz außerhalb: null', () => {
    expect(tileSelectRect(grid(), { tx: 3, ty: 0 }, 12, 8)).toBeNull();
  });
  it('passt zu selectedTile (Button „Kachel…“ erscheint nach dem Wählen)', () => {
    const g = grid({ ox: 3, oy: 2 });
    for (const t of [{ tx: -1, ty: -1 }, { tx: 0, ty: 0 }, { tx: 1, ty: 1 }]) {
      const r = tileSelectRect(g, t, 10, 9)!;
      expect(selectedTile(g, { x: r.x0, y: r.y0, w: r.x1 - r.x0 + 1, h: r.y1 - r.y0 + 1 }, 10, 9)).toEqual(t);
    }
  });
});
