import { describe, it, expect } from 'vitest';
import { resizeCel, tilesetSize, newImageFromInputs, resizeDefaults, newImageHint } from './resize';
import { DEFAULT_TILE_GRID, type TileGrid } from '../tiles/grid';
import { MAX_SIZE } from './Document';

/** Cel w×h, Pixel (x,y) = Wert y*100 + x + 1 (nie 0) */
function numbered(w: number, h: number): Uint32Array {
  const c = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) c[y * w + x] = y * 100 + x + 1;
  return c;
}

describe('resizeCel (Anker oben links)', () => {
  it('verkleinern schneidet rechts und unten ab', () => {
    const r = resizeCel(numbered(4, 3), 4, 3, 2, 2);
    expect(Array.from(r)).toEqual([1, 2, 101, 102]);
  });

  it('vergrößern behält den Inhalt oben links, neue Fläche transparent', () => {
    const r = resizeCel(numbered(2, 2), 2, 2, 3, 3);
    expect(Array.from(r)).toEqual([1, 2, 0, 101, 102, 0, 0, 0, 0]);
  });

  it('gemischt: breiter und niedriger', () => {
    const r = resizeCel(numbered(2, 3), 2, 3, 4, 2);
    expect(Array.from(r)).toEqual([1, 2, 0, 0, 101, 102, 0, 0]);
  });

  it('gemischt: schmaler und höher', () => {
    const r = resizeCel(numbered(3, 1), 3, 1, 1, 3);
    expect(Array.from(r)).toEqual([1, 0, 0]);
  });

  it('gleiche Größe: Kopie, nicht dasselbe Array', () => {
    const c = numbered(3, 2);
    const r = resizeCel(c, 3, 2, 3, 2);
    expect(Array.from(r)).toEqual(Array.from(c));
    expect(r).not.toBe(c);
  });

  it('wirft bei falscher Cel-Länge', () => {
    expect(() => resizeCel(new Uint32Array(5), 2, 3, 2, 2)).toThrow();
  });
});

describe('tilesetSize', () => {
  it('Gesamtgröße = Kachel × Anzahl', () => {
    expect(tilesetSize(16, 16, 8, 4)).toEqual({ width: 128, height: 64 });
    expect(tilesetSize(8, 12, 3, 5)).toEqual({ width: 24, height: 60 });
  });
  it('null über MAX_SIZE oder bei ungültigen Zahlen', () => {
    const over = Math.floor(MAX_SIZE / 16) + 1;
    expect(tilesetSize(16, 16, over - 1, 1)).not.toBeNull();
    expect(tilesetSize(16, 16, over, 1)).toBeNull();
    expect(tilesetSize(16, 16, 1, over)).toBeNull();
    expect(tilesetSize(0, 16, 1, 1)).toBeNull();
    expect(tilesetSize(16, 16, 0, 1)).toBeNull();
    expect(tilesetSize(1.5, 16, 1, 1)).toBeNull();
    expect(tilesetSize(NaN, 16, 1, 1)).toBeNull();
  });
});

describe('newImageFromInputs', () => {
  const size = { w: '32', h: '24', tw: '16', th: '16', cols: '4', rows: '2' };
  it('Größe: Breite × Höhe, ohne Kachel', () => {
    expect(newImageFromInputs(false, size)).toEqual({ width: 32, height: 24 });
  });
  it('Tileset: Kachel × Anzahl, mit Kachel', () => {
    expect(newImageFromInputs(true, size)).toEqual({ width: 64, height: 32, tile: { w: 16, h: 16 } });
  });
  it('Leerzeichen am Rand sind erlaubt', () => {
    expect(newImageFromInputs(false, { ...size, w: ' 32 ' })).toEqual({ width: 32, height: 24 });
  });
  it('ungültig: leer, gebrochen, negativ, 0, über MAX_SIZE, Buchstaben', () => {
    for (const w of ['', '3.5', '-4', '0', String(MAX_SIZE + 1), 'abc', '1e2']) expect(newImageFromInputs(false, { ...size, w })).toBeNull();
    expect(newImageFromInputs(true, { ...size, cols: String(MAX_SIZE / 16 + 1) })).toBeNull(); // eine Kachel zu breit
    expect(newImageFromInputs(true, { ...size, th: '' })).toBeNull();
  });
  it('im jeweils anderen Modus zählen die fremden Felder nicht', () => {
    expect(newImageFromInputs(false, { ...size, cols: 'x' })).toEqual({ width: 32, height: 24 });
    expect(newImageFromInputs(true, { ...size, w: 'x' })).toEqual({ width: 64, height: 32, tile: { w: 16, h: 16 } });
  });
});

describe('resizeDefaults', () => {
  const grid = (p: Partial<TileGrid> = {}): TileGrid => ({ ...DEFAULT_TILE_GRID, ...p });
  it('Raster aus: aktuelle Größe, Tileset aus, zuletzt eingestellte Kachelgröße mit passender Anzahl', () => {
    expect(resizeDefaults(40, 20, grid())).toEqual({ tileset: false, w: 40, h: 20, tw: 16, th: 16, cols: 3, rows: 2 });
    expect(resizeDefaults(40, 20, grid({ w: 8, h: 8 }))).toMatchObject({ tileset: false, tw: 8, th: 8, cols: 5, rows: 3 });
  });
  it('Raster an: Kachelgröße des Rasters, Anzahl aufgerundet', () => {
    expect(resizeDefaults(40, 20, grid({ on: true, w: 8, h: 6 }))).toEqual({ tileset: true, w: 40, h: 20, tw: 8, th: 6, cols: 5, rows: 4 });
  });
  it('aufgerundet über MAX_SIZE: abgerundet', () => {
    // z. B. 256 / 48 = 5,33 → 6 × 48 = 288 > 256 → 5
    const n = Math.floor(MAX_SIZE / 48);
    expect(MAX_SIZE % 48).not.toBe(0);
    expect(resizeDefaults(MAX_SIZE, MAX_SIZE, grid({ on: true, w: 48, h: 48 }))).toMatchObject({ cols: n, rows: n });
  });
  it('Kachel größer als das Bild: Anzahl 1', () => {
    expect(resizeDefaults(10, 10, grid({ on: true, w: 32, h: 32 }))).toMatchObject({ cols: 1, rows: 1 });
  });
});

describe('newImageHint', () => {
  const cur = { width: 64, height: 64 };
  it('ungültig: gesperrt, Warnung', () => {
    expect(newImageHint(null, false, cur)).toMatchObject({ ok: false, warn: true });
  });
  it('neues Projekt: Größe bzw. Gesamtgröße', () => {
    expect(newImageHint({ width: 32, height: 24 }, false, cur)).toEqual({ text: '32 × 24', ok: true, warn: false });
    expect(newImageHint({ width: 128, height: 64, tile: { w: 16, h: 16 } }, false, cur).text).toBe('Gesamt 128 × 64');
  });
  it('Leinwand ändern: Abschneiden rechts, unten, beides', () => {
    expect(newImageHint({ width: 48, height: 64 }, true, cur)).toMatchObject({ ok: true, warn: true, text: '48 × 64 – Inhalt rechts wird abgeschnitten' });
    expect(newImageHint({ width: 96, height: 40 }, true, cur).text).toContain('Inhalt unten wird');
    expect(newImageHint({ width: 48, height: 40 }, true, cur).text).toContain('rechts und unten');
  });
  it('Leinwand ändern: vergrößern ohne Warnung', () => {
    expect(newImageHint({ width: 96, height: 80 }, true, cur)).toEqual({ text: '96 × 80', ok: true, warn: false });
  });
  it('gleiche Größe: ohne Tileset gesperrt, mit Tileset erlaubt (setzt das Raster)', () => {
    expect(newImageHint({ width: 64, height: 64 }, true, cur).ok).toBe(false);
    expect(newImageHint({ width: 64, height: 64, tile: { w: 16, h: 16 } }, true, cur).ok).toBe(true);
  });
});
