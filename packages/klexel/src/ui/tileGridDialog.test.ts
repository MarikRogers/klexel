import { describe, it, expect } from 'vitest';
import { gridFromInputs } from './tileGridDialog';
import { DEFAULT_TILE_GRID } from '../tiles/grid';
import { MAX_SIZE } from '../model/Document';

const base = { ...DEFAULT_TILE_GRID, on: true, snap: 'magnet' as const };

describe('gridFromInputs', () => {
  it('übernimmt gültige Zahlen, behält an/aus und Einrasten', () => {
    expect(gridFromInputs(base, { w: '8', h: ' 12 ', ox: '3', oy: '0' })).toEqual({ ...base, w: 8, h: 12, ox: 3, oy: 0 });
  });
  it('normalisiert den Versatz', () => {
    expect(gridFromInputs(base, { w: '8', h: '8', ox: '10', oy: '-1' })).toMatchObject({ ox: 2, oy: 7 });
  });
  it('leere, gebrochene oder zu große Eingaben sind ungültig', () => {
    for (const w of ['', '1.5', 'abc', '0', String(MAX_SIZE + 1), '1e1']) {
      expect(gridFromInputs(base, { w, h: '8', ox: '0', oy: '0' })).toBeNull();
    }
    expect(gridFromInputs(base, { w: '8', h: '8', ox: '', oy: '0' })).toBeNull();
  });
});
