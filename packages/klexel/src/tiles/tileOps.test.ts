import { describe, it, expect } from 'vitest';
import { clipToImage, tileIsEmpty, tileTapAction, stampOrigin, tileKey, tilesAlong } from './tileOps';
import { DEFAULT_TILE_GRID, type TileGrid } from './grid';

const grid = (p: Partial<TileGrid> = {}): TileGrid => ({ ...DEFAULT_TILE_GRID, on: true, w: 8, h: 8, ...p });
const W = 20, H = 12;
const cel = (pixels: Array<[number, number, number]> = []) => {
  const c = new Uint32Array(W * H);
  for (const [x, y, v] of pixels) c[y * W + x] = v;
  return c;
};

describe('clipToImage', () => {
  it('schneidet mit dem Bild', () => {
    expect(clipToImage({ x: -3, y: 8, w: 8, h: 8 }, W, H)).toEqual({ x: 0, y: 8, w: 5, h: 4 });
    expect(clipToImage({ x: 2, y: 2, w: 3, h: 3 }, W, H)).toEqual({ x: 2, y: 2, w: 3, h: 3 });
  });
  it('null, wenn das Rechteck ganz außerhalb liegt', () => {
    expect(clipToImage({ x: 20, y: 0, w: 8, h: 8 }, W, H)).toBeNull();
    expect(clipToImage({ x: -8, y: 0, w: 8, h: 8 }, W, H)).toBeNull();
  });
});

describe('tileIsEmpty', () => {
  const r = { x: 8, y: 0, w: 8, h: 8 };
  it('leere Kachel und fehlendes Cel', () => {
    expect(tileIsEmpty(cel(), W, H, r)).toBe(true);
    expect(tileIsEmpty(undefined, W, H, r)).toBe(true);
  });
  it('ein Pixel mit Alpha 1 zählt als Inhalt', () => {
    expect(tileIsEmpty(cel([[15, 7, 0xffffff01]]), W, H, r)).toBe(false);
  });
  it('voll transparent mit Farbe zählt nicht', () => {
    expect(tileIsEmpty(cel([[9, 1, 0xff000000]]), W, H, r)).toBe(true);
  });
  it('Inhalt knapp außerhalb zählt nicht', () => {
    expect(tileIsEmpty(cel([[7, 0, 0xff0000ff], [16, 0, 0xff0000ff], [8, 8, 0xff0000ff]]), W, H, r)).toBe(true);
  });
  it('Rechteck über den Bildrand wird beschnitten geprüft', () => {
    expect(tileIsEmpty(cel([[19, 11, 0xff0000ff]]), W, H, { x: 16, y: 8, w: 8, h: 8 })).toBe(false);
    expect(tileIsEmpty(cel(), W, H, { x: 16, y: 8, w: 8, h: 8 })).toBe(true);
  });
});

describe('tileTapAction', () => {
  const full = cel([[10, 3, 0xff0000ff]]);
  it('Kachel mit Inhalt: alle Modi wählen das Kachelrechteck (einschließlich)', () => {
    for (const mode of ['replace', 'add', 'subtract'] as const) {
      expect(tileTapAction(grid(), 12, 5, mode, full, W, H)).toEqual({ kind: 'select', rect: { x0: 8, y0: 0, x1: 15, y1: 7 } });
    }
  });
  it('leere Kachel: Neu hebt auf, + und − tun nichts', () => {
    expect(tileTapAction(grid(), 2, 2, 'replace', full, W, H)).toEqual({ kind: 'deselect' });
    expect(tileTapAction(grid(), 2, 2, 'add', full, W, H)).toEqual({ kind: 'none' });
    expect(tileTapAction(grid(), 2, 2, 'subtract', full, W, H)).toEqual({ kind: 'none' });
  });
  it('außerhalb des Bildes wie leer', () => {
    expect(tileTapAction(grid(), -1, 3, 'replace', full, W, H)).toEqual({ kind: 'deselect' });
    expect(tileTapAction(grid(), 25, 3, 'add', full, W, H)).toEqual({ kind: 'none' });
    expect(tileTapAction(grid(), 3, 12, 'replace', full, W, H)).toEqual({ kind: 'deselect' });
  });
  it('Randkachel mit Versatz: Rechteck beschnitten, Inhalt nur im sichtbaren Teil', () => {
    const g = grid({ ox: 3, oy: 3 });
    // Kachel (−1, −1) reicht von −5..2 → sichtbar 0..2
    expect(tileTapAction(g, 1, 1, 'replace', cel([[2, 2, 0xff0000ff]]), W, H))
      .toEqual({ kind: 'select', rect: { x0: 0, y0: 0, x1: 2, y1: 2 } });
    expect(tileTapAction(g, 1, 1, 'replace', cel([[3, 3, 0xff0000ff]]), W, H)).toEqual({ kind: 'deselect' });
    // rechte untere Kachel 19..26 × 11..18 → sichtbar 19 × 11
    expect(tileTapAction(g, 19, 11, 'replace', cel([[19, 11, 0xff0000ff]]), W, H))
      .toEqual({ kind: 'select', rect: { x0: 19, y0: 11, x1: 19, y1: 11 } });
  });
});

describe('stampOrigin', () => {
  it('Raster an: linke obere Ecke der Kachel unter dem Finger', () => {
    expect(stampOrigin(grid(), 12, 5, 8, 8)).toEqual({ x: 8, y: 0 });
    expect(stampOrigin(grid({ ox: 3, oy: 5 }), 2, 4, 4, 4)).toEqual({ x: -5, y: -3 });
    expect(stampOrigin(grid(), -1, -9, 8, 8)).toEqual({ x: -8, y: -16 });
  });
  it('Raster aus: mittig unter dem Finger', () => {
    expect(stampOrigin({ ...grid(), on: false }, 10, 10, 4, 4)).toEqual({ x: 8, y: 8 });
    expect(stampOrigin({ ...grid(), on: false }, 10, 10, 5, 3)).toEqual({ x: 8, y: 9 });
  });
});

describe('tileKey', () => {
  it('gleich innerhalb einer Kachel, verschieden bei Nachbarn', () => {
    const g = grid();
    expect(tileKey(g, 8, 0)).toBe(tileKey(g, 15, 7));
    expect(tileKey(g, 7, 0)).not.toBe(tileKey(g, 8, 0));
    expect(tileKey(g, 8, 7)).not.toBe(tileKey(g, 8, 8));
    expect(tileKey(g, -1, 0)).not.toBe(tileKey(g, 0, 0));
  });
});

describe('tilesAlong', () => {
  const g = grid();
  it('ein Punkt je Kachel entlang der Strecke, ohne Startkachel', () => {
    expect(tilesAlong(g, 4, 4, 36, 4).map(([x, y]) => tileKey(g, x, y))).toEqual(['1,0', '2,0', '3,0', '4,0']);
  });
  it('innerhalb einer Kachel: nichts', () => {
    expect(tilesAlong(g, 1, 1, 6, 6)).toEqual([]);
  });
  it('diagonal und rückwärts', () => {
    const keys = tilesAlong(g, 20, 20, 3, 3).map(([x, y]) => tileKey(g, x, y));
    expect(keys[keys.length - 1]).toBe('0,0');
    expect(new Set(keys).size).toBe(keys.length);
  });
});
