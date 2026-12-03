import { describe, it, expect } from 'vitest';
import { BenchHistory } from './benchHistory';
import { wrapLayout, seamLayout, neighborLayout, benchSize, fillBench, type BenchLayout } from './bench';
import { DEFAULT_TILE_GRID, type TileGrid } from './grid';
import { PixelDocument } from '../model/Document';
import { History } from '../model/History';
import { floodFill } from '../tools/fill';
import { FreehandStroke } from '../draw/freehand';

const R = 0xff0000ff, G = 0x00ff00ff, B = 0x0000ffff;
const grid = (p: Partial<TileGrid> = {}): TileGrid => ({ ...DEFAULT_TILE_GRID, on: true, w: 4, h: 4, ...p });

function setup(layout: BenchLayout, w = 12, h = 8, g = grid()) {
  const sheet = new PixelDocument(w, h);
  const sheetHistory = new History(sheet);
  const size = benchSize(layout, g);
  const bench = new PixelDocument(size.width, size.height);
  fillBench(layout, g, sheet, bench);
  const bh = new BenchHistory(bench, sheet, sheetHistory, layout, g);
  return { sheet, sheetHistory, bench, bh, g };
}

const px = (d: PixelDocument, x: number, y: number) => d.cel(d.activeId, d.currentFrameId)?.[y * d.width + x] ?? 0;
const snapshot = (d: PixelDocument) => Array.from(d.cel(d.activeId, d.currentFrameId) ?? new Uint32Array(d.width * d.height));

describe('BenchHistory: Rückschreiben', () => {
  it('Strich über die Grenze zweier nicht benachbarter Quellen: beide Quellen, ein Undo-Schritt', () => {
    // Kachel (0,0) links, Kachel (2,1) rechts daneben
    const { sheet, sheetHistory, bench, bh } = setup(seamLayout({ tx: 0, ty: 0 }, { tx: 2, ty: 1 }, 'right'));
    bh.begin();
    bh.set(3, 1, R); // rechter Rand von (0,0)
    bh.set(4, 1, R); // linker Rand von (2,1)
    expect(bh.commit()).toBe(true);
    expect(px(sheet, 3, 1)).toBe(R);
    expect(px(sheet, 8, 5)).toBe(R);
    expect(snapshot(sheet).filter(v => v).length).toBe(2);
    expect(px(bench, 3, 1)).toBe(R);
    expect(px(bench, 4, 1)).toBe(R);
    expect(sheetHistory.canUndo).toBe(true);
    expect(bh.undo()).toBe(true);
    expect(snapshot(sheet).every(v => v === 0)).toBe(true);
    expect(snapshot(bench).every(v => v === 0)).toBe(true);
    expect(sheetHistory.canUndo).toBe(false);
  });

  it('Wrap: ein Pixel erscheint sofort (noch im Strich) in allen neun Plätzen', () => {
    const { sheet, bench, bh } = setup(wrapLayout({ tx: 1, ty: 0 }));
    bh.begin();
    expect(bh.set(4 + 1, 4 + 2, G)).toBe(true); // Mittelplatz, Pixel (1,2) der Kachel
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) expect(px(bench, c * 4 + 1, r * 4 + 2)).toBe(G);
    expect(snapshot(bench).filter(v => v).length).toBe(9);
    bh.commit();
    expect(px(sheet, 5, 2)).toBe(G);
    expect(snapshot(sheet).filter(v => v).length).toBe(1);
  });

  it('cancel hinterlässt Blatt und Werkbank wie vorher, ohne Undo-Schritt', () => {
    const { sheet, sheetHistory, bench, bh } = setup(wrapLayout({ tx: 0, ty: 0 }));
    sheet.ensureCel(1, 1)[0] = B; bh.refill();
    const s0 = snapshot(sheet), b0 = snapshot(bench);
    bh.begin();
    bh.set(0, 0, R); bh.set(5, 5, R); bh.set(11, 11, G);
    bh.cancel();
    expect(snapshot(sheet)).toEqual(s0);
    expect(snapshot(bench)).toEqual(b0);
    expect(sheetHistory.canUndo).toBe(false);
  });

  it('leerer Platz und Pixel außerhalb des Bildes: nur in der Werkbank, nach commit wieder weg', () => {
    // Kachel (2,0) ist bei Breite 10 angeschnitten (x 8..9), zweiter Platz leer
    const layout: BenchLayout = { cols: 2, rows: 1, slots: [{ tx: 2, ty: 0 }, null] };
    const { sheet, sheetHistory, bench, bh } = setup(layout, 10, 4);
    bh.begin();
    expect(bh.set(5, 1, R)).toBe(true); // leerer Platz
    expect(bh.set(3, 1, R)).toBe(true); // außerhalb des Bildes
    expect(px(bench, 5, 1)).toBe(R);
    expect(bh.commit()).toBe(false); // nichts im Blatt geändert
    expect(sheetHistory.canUndo).toBe(false);
    expect(snapshot(sheet).every(v => v === 0)).toBe(true);
    expect(px(bench, 5, 1)).toBe(0);
    expect(px(bench, 3, 1)).toBe(0);
  });

  it('außerhalb der Werkbank: false, nichts geändert', () => {
    const { bh, sheet } = setup(wrapLayout({ tx: 0, ty: 0 }));
    bh.begin();
    expect(bh.set(-1, 0, R)).toBe(false);
    expect(bh.set(12, 0, R)).toBe(false);
    expect(bh.commit()).toBe(false);
    expect(snapshot(sheet).every(v => v === 0)).toBe(true);
  });
});

describe('BenchHistory mit vorhandenen Werkzeugen', () => {
  it('floodFill über einen leeren Platz terminiert und ändert im Blatt nur Quellpixel', () => {
    const layout: BenchLayout = { cols: 3, rows: 1, slots: [{ tx: 0, ty: 0 }, null, { tx: 1, ty: 0 }] };
    const { sheet, bench, bh } = setup(layout, 8, 4);
    bh.begin();
    floodFill(bench, bh, 0, 0, R);
    expect(bh.commit()).toBe(true);
    // Beide Quellkacheln voll, das ganze Blatt (8×4) ist genau diese zwei Kacheln
    expect(snapshot(sheet).every(v => v === R)).toBe(true);
    // Leerer Platz nach commit wieder leer
    for (let y = 0; y < 4; y++) for (let x = 4; x < 8; x++) expect(px(bench, x, y)).toBe(0);
  });

  it('floodFill über eine angeschnittene Randkachel terminiert', () => {
    const { sheet, bh, bench } = setup(seamLayout({ tx: 1, ty: 0 }, { tx: 2, ty: 0 }, 'right'), 10, 4);
    bh.begin();
    floodFill(bench, bh, 0, 0, G);
    bh.commit();
    for (let x = 0; x < 10; x++) expect(px(sheet, x, 0)).toBe(x >= 4 ? G : 0);
  });

  it('floodFill im Wrap füllt über die Naht in die Kopien, im Blatt nur die eine Kachel', () => {
    const { sheet, bh, bench } = setup(wrapLayout({ tx: 1, ty: 0 }), 12, 4);
    bh.begin();
    floodFill(bench, bh, 5, 5, B);
    bh.commit();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 12; x++) expect(px(sheet, x, y)).toBe(x >= 4 && x < 8 ? B : 0);
  });

  it('floodFill terminiert auch, wenn Blatt und Werkbank vorher auseinanderliefen', () => {
    const { sheet, bh, bench } = setup(wrapLayout({ tx: 0, ty: 0 }), 4, 4);
    sheet.ensureCel(1, 1)[5] = R; // Blatt geändert, Werkbank nicht neu gefüllt
    bh.begin();
    floodFill(bench, bh, 0, 0, R);
    bh.commit();
    expect(snapshot(sheet).every(v => v === R)).toBe(true);
    expect(snapshot(bench).every(v => v === R)).toBe(true);
  });

  it('Pixel-perfect-Stift über eine Platzgrenze ergibt dasselbe Muster wie direkt im Blatt', () => {
    // Naht (0,0)|(1,0) entspricht genau dem Blatt 8×4: Werkbank-Koordinaten = Blatt-Koordinaten
    const { sheet, bh } = setup(seamLayout({ tx: 0, ty: 0 }, { tx: 1, ty: 0 }, 'right'), 8, 4);
    const ref = new PixelDocument(8, 4); const refH = new History(ref);
    const pts: Array<[number, number]> = [[2, 0], [3, 0], [3, 1], [4, 1], [4, 2], [5, 2]]; // L-Ecken über die Naht x = 3|4
    for (const [doc, h] of [[sheet, bh], [ref, refH]] as const) {
      const s = new FreehandStroke(() => h, () => true);
      s.begin();
      // Einzelschritte wie Zeigerbewegungen, damit der Filter Ecken entfernt
      for (const [x, y] of pts) s.point(x, y, R);
      expect(s.end(true)).toBe(true);
      void doc;
    }
    expect(snapshot(sheet)).toEqual(snapshot(ref));
    // Der Filter hat wirklich etwas entfernt (sonst prüft der Test unset nicht)
    expect(snapshot(ref).filter(v => v).length).toBeLessThan(pts.length);
  });

  it('Pixel-perfect im Wrap: das zurückgenommene Pixel verschwindet auch in den Kopien', () => {
    const { bench, bh } = setup(wrapLayout({ tx: 0, ty: 0 }), 4, 4);
    bh.begin();
    bh.set(5, 5, R);
    expect(px(bench, 1, 1)).toBe(R);
    expect(bh.unset(5, 5)).toBe(true);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) expect(px(bench, c * 4 + 1, r * 4 + 1)).toBe(0);
    expect(bh.commit()).toBe(false);
  });

  it('unset auf leerem Platz stellt den Wert vom Strichbeginn her', () => {
    const layout: BenchLayout = { cols: 2, rows: 1, slots: [{ tx: 0, ty: 0 }, null] };
    const { bench, bh } = setup(layout, 4, 4);
    bh.begin();
    bh.set(6, 1, R);
    expect(bh.unset(6, 1)).toBe(true);
    expect(px(bench, 6, 1)).toBe(0);
    expect(bh.unset(6, 1)).toBe(false);
    bh.cancel();
  });
});

describe('BenchHistory: Undo, Redo, dropLast', () => {
  it('undo und redo füllen die Werkbank neu', () => {
    const { sheet, bench, bh } = setup(wrapLayout({ tx: 0, ty: 0 }), 4, 4);
    bh.begin(); bh.set(0, 0, R); bh.commit();
    bh.undo();
    expect(px(sheet, 0, 0)).toBe(0);
    expect(px(bench, 8, 8)).toBe(0);
    expect(bh.canRedo).toBe(true);
    bh.redo();
    expect(px(sheet, 0, 0)).toBe(R);
    expect(px(bench, 8, 8)).toBe(R);
    expect(bh.canUndo).toBe(true);
  });

  it('dropLast nimmt den letzten Strich zurück, als wäre er nie entstanden', () => {
    const { sheet, sheetHistory, bench, bh } = setup(wrapLayout({ tx: 0, ty: 0 }), 4, 4);
    bh.begin(); bh.set(1, 1, G); bh.commit();
    bh.begin(); bh.set(2, 2, R); bh.commit();
    expect(bh.dropLast()).toBe(true);
    expect(px(sheet, 2, 2)).toBe(0);
    expect(px(bench, 6, 6)).toBe(0);
    expect(px(bench, 5, 5)).toBe(G);
    expect(sheetHistory.canRedo).toBe(false);
    expect(sheetHistory.canUndo).toBe(true);
  });

  it('Undo wirkt auch auf Schritte, die vor dem Öffnen der Werkbank im Blatt entstanden', () => {
    const sheet = new PixelDocument(4, 4); const sheetHistory = new History(sheet);
    sheetHistory.begin(); sheetHistory.set(0, 0, B); sheetHistory.commit();
    const layout = wrapLayout({ tx: 0, ty: 0 });
    const bench = new PixelDocument(12, 12);
    const bh = new BenchHistory(bench, sheet, sheetHistory, layout, grid());
    bh.refill();
    expect(px(bench, 4, 4)).toBe(B);
    bh.undo();
    expect(px(bench, 4, 4)).toBe(0);
  });

  it('strokeOpen folgt der Blatt-History', () => {
    const { sheetHistory, bh } = setup(wrapLayout({ tx: 0, ty: 0 }), 4, 4);
    bh.begin();
    expect(bh.strokeOpen).toBe(true); expect(sheetHistory.strokeOpen).toBe(true);
    bh.commit();
    expect(bh.strokeOpen).toBe(false);
  });
});

describe('BenchHistory: Ebenen, Frames, Belegung', () => {
  it('schreibt in die aktive Ebene; andere Ebenen bleiben unberührt', () => {
    const sheet = new PixelDocument(4, 4); const sheetHistory = new History(sheet);
    const upper = sheet.createLayer(); sheet.insertLayer(upper, 1);
    sheet.ensureCel(1, 1)[0] = B;
    sheet.activeId = upper.id;
    const layout = wrapLayout({ tx: 0, ty: 0 });
    const bench = new PixelDocument(12, 12);
    const bh = new BenchHistory(bench, sheet, sheetHistory, layout, grid());
    bh.refill();
    bh.begin(); bh.set(4, 4, R);
    // Schon während des Strichs: gespiegelt wird der Wert der bearbeiteten Ebene
    expect(bench.cel(upper.id, 1)![8 * 12 + 8]).toBe(R);
    expect(bench.getComposite(0, 0)).toBe(R);
    bh.commit();
    expect(sheet.cel(upper.id, 1)![0]).toBe(R);
    expect(sheet.cel(1, 1)![0]).toBe(B);
    expect(bench.getComposite(8, 8)).toBe(R);
  });

  it('schreibt in den aktuellen Frame des Blatts', () => {
    const sheet = new PixelDocument(4, 4); const sheetHistory = new History(sheet);
    const f2 = sheet.createFrame(); sheet.insertFrame(f2, 1); sheet.currentFrameId = f2.id;
    const bench = new PixelDocument(12, 12);
    const bh = new BenchHistory(bench, sheet, sheetHistory, wrapLayout({ tx: 0, ty: 0 }), grid());
    bh.refill();
    bh.begin(); bh.set(0, 0, R); bh.commit();
    expect(sheet.cel(1, f2.id)![0]).toBe(R);
    expect(sheet.cel(1, 1)?.[0] ?? 0).toBe(0);
  });

  it('gesperrte Ebene: drawBlockReason der Werkbank meldet locked', () => {
    const { sheet, bench, bh } = setup(wrapLayout({ tx: 0, ty: 0 }), 4, 4);
    sheet.layers[0].locked = true; bh.refill();
    expect(bench.drawBlockReason()).toBe('locked');
  });

  it('Ebenen- und Frame-Methoden werfen, commitProps ohne offene Änderung nicht', () => {
    const { bh } = setup(wrapLayout({ tx: 0, ty: 0 }), 4, 4);
    expect(() => bh.addLayer()).toThrow();
    expect(() => bh.removeFrame()).toThrow();
    expect(() => bh.setProps(1, { visible: false })).toThrow();
    expect(() => bh.resize(2, 2)).toThrow();
    expect(bh.commitProps()).toBe(false);
  });

  it('setLayout belegt neu und füllt aus dem Blatt', () => {
    const g = grid();
    const sheet = new PixelDocument(12, 4); const sheetHistory = new History(sheet);
    sheet.ensureCel(1, 1)[8] = G; // Kachel (2,0)
    const layout = neighborLayout(g, { tx: 1, ty: 0 }, 12, 4);
    const bench = new PixelDocument(12, 12);
    const bh = new BenchHistory(bench, sheet, sheetHistory, layout, g);
    bh.refill();
    expect(px(bench, 8, 4)).toBe(G); // rechter Nachbar
    const slots = [...layout.slots]; slots[5] = null;
    bh.setLayout({ ...layout, slots });
    expect(px(bench, 8, 4)).toBe(0);
    expect(bh.currentLayout.slots[5]).toBeNull();
  });
});

describe('BenchHistory: Leinwandgröße im Blatt-Stapel', () => {
  function open(sheet: PixelDocument, sheetHistory: History) {
    const layout = wrapLayout({ tx: 0, ty: 0 });
    const size = benchSize(layout, grid());
    const bench = new PixelDocument(size.width, size.height);
    fillBench(layout, grid(), sheet, bench);
    return { bench, bh: new BenchHistory(bench, sheet, sheetHistory, layout, grid()) };
  }

  it('Undo hält vor einem resize an: Blattgröße bleibt, Werkbank passt weiter', () => {
    const sheet = new PixelDocument(8, 8);
    const sheetHistory = new History(sheet);
    sheetHistory.resize(12, 8);
    sheetHistory.begin(); sheetHistory.set(1, 1, R); sheetHistory.commit();
    const { bh } = open(sheet, sheetHistory);
    expect(bh.canUndo).toBe(true);
    expect(bh.undo()).toBe(true); // Pixel-Schritt
    expect(px(sheet, 1, 1)).toBe(0);
    expect(bh.canUndo).toBe(false);
    expect(bh.undo()).toBe(false);
    expect(sheet.width).toBe(12);
    expect(sheetHistory.canUndo).toBe(true); // nach dem Schließen wieder möglich
  });

  it('Redo hält vor einem resize an', () => {
    const sheet = new PixelDocument(8, 8);
    const sheetHistory = new History(sheet);
    sheetHistory.resize(12, 8);
    sheetHistory.undo();
    const { bh } = open(sheet, sheetHistory);
    expect(bh.canRedo).toBe(false);
    expect(bh.redo()).toBe(false);
    expect(sheet.width).toBe(8);
  });
});
