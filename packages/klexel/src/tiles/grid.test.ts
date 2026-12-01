import { describe, it, expect } from 'vitest';
import { DEFAULT_TILE_GRID, TILE_PRESETS, parseTileGrid, tileAt, tileRect, gridLines, gridVisible, type TileGrid } from './grid';
import { MAX_SIZE } from '../model/Document';

const grid = (p: Partial<TileGrid> = {}): TileGrid => ({ ...DEFAULT_TILE_GRID, on: true, ...p });

describe('Standardwerte', () => {
  it('Raster aus, 16×16, kein Versatz, hartes Einrasten', () => {
    expect(DEFAULT_TILE_GRID).toEqual({ on: false, w: 16, h: 16, ox: 0, oy: 0, snap: 'hard' });
    expect(TILE_PRESETS).toEqual([8, 16, 32]);
  });
});

describe('parseTileGrid', () => {
  it('übernimmt gültige Werte', () => {
    const g = { on: true, w: 8, h: 12, ox: 3, oy: 5, snap: 'magnet' };
    expect(parseTileGrid(g)).toEqual(g);
  });
  it('liefert eine Kopie, nicht das Eingabeobjekt', () => {
    const g = { on: true, w: 8, h: 8, ox: 0, oy: 0, snap: 'off' };
    expect(parseTileGrid(g)).not.toBe(g);
  });
  it('lehnt ungültige Größen ab', () => {
    for (const w of [0, -1, 1.5, MAX_SIZE + 1, NaN, '8']) expect(parseTileGrid({ ...DEFAULT_TILE_GRID, w })).toBeNull();
    expect(parseTileGrid({ ...DEFAULT_TILE_GRID, h: 0 })).toBeNull();
    expect(parseTileGrid({ ...DEFAULT_TILE_GRID, w: MAX_SIZE, h: 1 })).not.toBeNull();
  });
  it('lehnt unbekannten Einrastmodus, fehlendes on und Nicht-Objekte ab', () => {
    expect(parseTileGrid({ ...DEFAULT_TILE_GRID, snap: 'soft' })).toBeNull();
    expect(parseTileGrid({ ...DEFAULT_TILE_GRID, on: 1 })).toBeNull();
    expect(parseTileGrid(null)).toBeNull();
    expect(parseTileGrid('16x16')).toBeNull();
    expect(parseTileGrid({ ...DEFAULT_TILE_GRID, ox: 1.5 })).toBeNull();
  });
  it('normalisiert den Versatz in 0..Kachelgröße−1', () => {
    expect(parseTileGrid({ ...DEFAULT_TILE_GRID, ox: 18, oy: -3 })).toMatchObject({ ox: 2, oy: 13 });
    expect(parseTileGrid({ ...DEFAULT_TILE_GRID, ox: 16, oy: 32 })).toMatchObject({ ox: 0, oy: 0 });
  });
});

describe('tileAt / tileRect', () => {
  it('ohne Versatz', () => {
    const g = grid({ w: 8, h: 8 });
    expect(tileAt(g, 0, 0)).toEqual({ col: 0, row: 0 });
    expect(tileAt(g, 7, 7)).toEqual({ col: 0, row: 0 });
    expect(tileAt(g, 8, 15)).toEqual({ col: 1, row: 1 });
  });
  it('negative Koordinaten gehören zur Kachel links/oberhalb', () => {
    const g = grid({ w: 8, h: 8 });
    expect(tileAt(g, -1, -8)).toEqual({ col: -1, row: -1 });
    expect(tileAt(g, -9, 0)).toEqual({ col: -2, row: 0 });
  });
  it('mit Versatz und ungleicher Breite/Höhe', () => {
    const g = grid({ w: 16, h: 8, ox: 4, oy: 2 });
    expect(tileAt(g, 3, 1)).toEqual({ col: -1, row: -1 });
    expect(tileAt(g, 4, 2)).toEqual({ col: 0, row: 0 });
    expect(tileAt(g, 20, 10)).toEqual({ col: 1, row: 1 });
    expect(tileRect(g, 0, 0)).toEqual({ x: 4, y: 2, w: 16, h: 8 });
    expect(tileRect(g, -1, 2)).toEqual({ x: -12, y: 18, w: 16, h: 8 });
  });
  it('tileRect ist die Umkehrung von tileAt', () => {
    const g = grid({ w: 5, h: 7, ox: 3, oy: 6 });
    for (let y = -10; y < 30; y += 3) for (let x = -10; x < 30; x += 4) {
      const { col, row } = tileAt(g, x, y);
      const r = tileRect(g, col, row);
      expect(x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h).toBe(true);
    }
  });
});

describe('gridLines', () => {
  it('Bild ist Vielfaches der Kachelgröße: Linien inklusive beider Ränder', () => {
    expect(gridLines(grid({ w: 8, h: 16 }), 32, 32)).toEqual({ xs: [0, 8, 16, 24, 32], ys: [0, 16, 32] });
  });
  it('mit Versatz und angeschnittenen Kacheln: nur Linien innerhalb des Bildes', () => {
    expect(gridLines(grid({ w: 8, h: 8, ox: 3, oy: 5 }), 20, 10)).toEqual({ xs: [3, 11, 19], ys: [5] });
  });
  it('Kachel größer als das Bild', () => {
    expect(gridLines(grid({ w: 64, h: 64 }), 32, 32)).toEqual({ xs: [0], ys: [0] });
  });
});

describe('gridVisible', () => {
  it('nur wenn an und die kleinere Kachelseite auf dem Bildschirm mindestens 4 px groß ist', () => {
    expect(gridVisible(grid({ w: 8, h: 8 }), 0.375)).toBe(false);
    expect(gridVisible(grid({ w: 8, h: 8 }), 0.5)).toBe(true);
    expect(gridVisible(grid({ w: 16, h: 2 }), 1)).toBe(false);
    expect(gridVisible(grid({ w: 16, h: 2 }), 2)).toBe(true);
    expect(gridVisible({ ...grid({ w: 8, h: 8 }), on: false }, 10)).toBe(false);
  });
});
