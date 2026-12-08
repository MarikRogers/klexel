import { describe, it, expect } from 'vitest';
import { snapMove, snapRect, snapResize, MAGNET_PX, MAGNET_MIN_DOC_PX } from './snap';
import { DEFAULT_TILE_GRID, type TileGrid, type SnapMode } from './grid';
import { resizeBox, type Box, type HandleId } from '../edit/resizeBox';
import { MAX_SIZE } from '../model/Document';

const grid = (snap: SnapMode, p: Partial<TileGrid> = {}): TileGrid => ({ ...DEFAULT_TILE_GRID, on: true, w: 16, h: 16, snap, ...p });
const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });

describe('snapMove: aus', () => {
  it('Einrasten aus oder Raster aus: gerundete Wunschposition', () => {
    expect(snapMove(box(3.4, 7.6, 8, 8), grid('off'), 4)).toEqual({ x: 3, y: 8 });
    expect(snapMove(box(3.4, 7.6, 8, 8), { ...grid('hard'), on: false }, 4)).toEqual({ x: 3, y: 8 });
  });
});

describe('snapMove: hart', () => {
  it('linke obere Ecke auf die nächste Kachellinie', () => {
    const g = grid('hard');
    expect(snapMove(box(7, 9, 16, 16), g, 4)).toEqual({ x: 0, y: 16 });
    expect(snapMove(box(8.5, 23.9, 16, 16), g, 4)).toEqual({ x: 16, y: 16 });
  });
  it('mit Versatz', () => {
    expect(snapMove(box(10, 0, 8, 8), grid('hard', { w: 8, h: 8, ox: 3, oy: 5 }), 4)).toEqual({ x: 11, y: -3 });
  });
  it('negative Positionen (Auswahl ragt links/oben aus dem Bild)', () => {
    expect(snapMove(box(-9, -23, 16, 16), grid('hard'), 4)).toEqual({ x: -16, y: -16 });
  });
  it('Auswahl größer als eine Kachel bleibt ganz, nur die Ecke rastet', () => {
    expect(snapMove(box(30, 2, 40, 20), grid('hard'), 4)).toEqual({ x: 32, y: 0 });
  });
});

describe('snapMove: magnetisch', () => {
  const g = grid('magnet');
  it('Schwelle in Bildschirmpixeln: bei Zoom 1 sind es 10 Dokumentpixel', () => {
    expect(MAGNET_PX).toBe(10);
    // x: rechte Kante 30 liegt 2 vor 32 → x 28; y: untere Kante 44 liegt 4 vor 48 (obere 40 ist 8 entfernt) → y 44
    expect(snapMove(box(26, 40, 4, 4), g, 1)).toEqual({ x: 28, y: 44 });
    // bei Zoom 3 (Schwelle 3,3) rastet nur noch x
    expect(snapMove(box(26, 40, 4, 4), g, 3)).toEqual({ x: 28, y: 40 });
  });
  it('bei hohem Zoom gilt die Mindestschwelle von 2 Dokumentpixeln', () => {
    expect(MAGNET_MIN_DOC_PX).toBe(2);
    // Zoom 10 → 10 px wären 1 Dokumentpixel; es gelten 2
    expect(snapMove(box(14, 40, 8, 8), g, 10)).toEqual({ x: 16, y: 40 });
    expect(snapMove(box(13, 40, 8, 8), g, 10)).toEqual({ x: 13, y: 40 });
    // Zoom 14: Abstand 2 rastet noch, 3 nicht
    expect(snapMove(box(18, 0, 8, 8), g, 14)).toEqual({ x: 16, y: 0 });
    expect(snapMove(box(19, 3, 8, 8), g, 14)).toEqual({ x: 19, y: 3 });
  });
  it('die nähere Kante gewinnt (rechte Kante näher als linke)', () => {
    // links 4 von 0 entfernt, rechts (4+10=14) nur 2 von 16
    expect(snapMove(box(4, 0, 10, 16), g, 1)).toEqual({ x: 6, y: 0 });
  });
  it('außerhalb der Schwelle bewegt sich die Auswahl pixelgenau frei', () => {
    expect(snapMove(box(5.6, 5.2, 3, 3), g, 4)).toEqual({ x: 6, y: 5 });
  });
  it('kein Drift: viele kleine Schritte aus derselben Startposition landen wie ein großer', () => {
    let pos = { x: 0, y: 0 };
    for (let i = 1; i <= 40; i++) pos = snapMove(box(0.25 * i, 0, 3, 3), g, 4);
    expect(pos).toEqual(snapMove(box(10, 0, 3, 3), g, 4));
    expect(pos).toEqual({ x: 10, y: 0 }); // 10 liegt 6 px vor 16 → bei Zoom 4 (Schwelle 2,5) frei
  });
});

describe('snapRect', () => {
  it('aus: nur geordnet', () => {
    expect(snapRect({ x0: 9, y0: 7, x1: 2, y1: 3 }, grid('off'), 4)).toEqual({ x0: 2, y0: 3, x1: 9, y1: 7 });
  });
  it('hart: innerhalb einer Kachel ergibt genau diese Kachel', () => {
    expect(snapRect({ x0: 18, y0: 3, x1: 20, y1: 5 }, grid('hard'), 4)).toEqual({ x0: 16, y0: 0, x1: 31, y1: 15 });
  });
  it('hart: über zwei Kacheln ergibt beide, auch bei vertauschten Ecken', () => {
    expect(snapRect({ x0: 20, y0: 5, x1: 12, y1: 3 }, grid('hard'), 4)).toEqual({ x0: 0, y0: 0, x1: 31, y1: 15 });
  });
  it('hart mit Versatz', () => {
    expect(snapRect({ x0: 3, y0: 5, x1: 3, y1: 5 }, grid('hard', { w: 8, h: 8, ox: 3, oy: 6 }), 4)).toEqual({ x0: 3, y0: -2, x1: 10, y1: 5 });
  });
  it('magnetisch: Ecken nahe einer Linie rasten, andere bleiben', () => {
    // Zoom 4 → Schwelle 2,5: links 1 → 0, rechte Kante 13 (Pixel 12) bleibt; oben 15 → 16, unten 31+1=32 rastet (ist schon Linie)
    expect(snapRect({ x0: 1, y0: 15, x1: 12, y1: 31 }, grid('magnet'), 4)).toEqual({ x0: 0, y0: 16, x1: 12, y1: 31 });
  });
  it('magnetisch: schmale Auswahl fällt nicht auf Breite 0 zusammen', () => {
    expect(snapRect({ x0: 15, y0: 0, x1: 15, y1: 0 }, grid('magnet'), 1)).toEqual({ x0: 15, y0: 0, x1: 15, y1: 0 });
  });
});

describe('snapResize', () => {
  const start = box(16, 16, 16, 16);
  const drag = (h: HandleId, dx: number, dy: number, g: TileGrid, zoom = 4, s = start) =>
    snapResize(h, s, resizeBox(h, s, dx, dy), g, zoom);

  it('aus: unverändertes Ergebnis von resizeBox', () => {
    expect(drag('e', 5, 0, grid('off'))).toEqual(resizeBox('e', start, 5, 0));
  });
  it('Balken hart: bewegte Kante auf Kachellinie, Gegenkante fest', () => {
    expect(drag('e', 9, 0, grid('hard'))).toEqual(box(16, 16, 32, 16));
    expect(drag('e', 5, 0, grid('hard'))).toEqual(box(16, 16, 16, 16));
    expect(drag('w', 9, 0, grid('hard'))).toEqual(box(16, 16, 16, 16));
    expect(drag('n', 0, -20, grid('hard'))).toEqual(box(16, 0, 16, 32));
  });
  it('Balken hart: Ziehen auf die Gegenkante hält eine Kachel statt Größe 0', () => {
    expect(drag('e', -14, 0, grid('hard'))).toEqual(box(16, 16, 16, 16));
    expect(drag('s', 0, -100, grid('hard'))).toEqual(box(16, 16, 16, 16));
  });
  it('Balken hart: Gegenkante nicht auf einer Linie', () => {
    const s = box(20, 0, 4, 4);
    expect(drag('e', 1, 0, grid('hard'), 4, s)).toEqual(box(20, 0, 12, 4));
  });
  it('Ecke hart: Breite und Höhe werden Kachelvielfache (Seitenverhältnis gibt nach)', () => {
    const r = drag('se', 20, 3, grid('hard'));
    expect(r.x).toBe(16); expect(r.y).toBe(16);
    expect(r.w % 16).toBe(0); expect(r.h % 16).toBe(0);
    expect(drag('se', 18, 18, grid('hard'))).toEqual(box(16, 16, 32, 32));
  });
  it('Ecke nw hart: rechte untere Ecke fest', () => {
    const r = drag('nw', -17, -17, grid('hard'));
    expect(r.x + r.w).toBe(32); expect(r.y + r.h).toBe(32);
    expect(r).toEqual(box(0, 0, 32, 32));
  });
  it('Ecke magnetisch: die Kante nahe einer Linie rastet, Seitenverhältnis bleibt', () => {
    const s = box(0, 0, 8, 4);
    // resizeBox ergibt 15×8; rechte Kante 15 liegt 1 vor 16 (Zoom 4 → Schwelle 2,5), untere 8 weit weg → 16×8
    expect(drag('se', 7, 0, grid('magnet'), 4, s)).toEqual(box(0, 0, 16, 8));
  });
  it('Ecke magnetisch, Kante nw: rechte untere Ecke fest', () => {
    const s = box(16, 16, 8, 8);
    // resizeBox nw um (−7, −7): 15×15 an (9, 9); linke und obere Kante liegen 1 neben der Linie 8 → 16×16 an (8, 8)
    const r = drag('nw', -7, -7, grid('magnet', { w: 8, h: 8 }), 1, s);
    expect(r.x + r.w).toBe(24); expect(r.y + r.h).toBe(24);
    expect(r).toEqual(box(8, 8, 16, 16));
  });
  it('Ecke magnetisch außerhalb der Schwelle: wie resizeBox', () => {
    const s = box(0, 0, 8, 4);
    expect(drag('se', 3, 0, grid('magnet'), 4, s)).toEqual(resizeBox('se', s, 3, 0));
  });
  it('Obergrenze MAX_SIZE bleibt', () => {
    const r = drag('e', 500, 0, grid('hard', { w: 48, h: 48 }), 4, box(0, 0, 48, 48));
    expect(r.w).toBeLessThanOrEqual(MAX_SIZE);
    expect(r.w).toBe(Math.floor(MAX_SIZE / 48) * 48);
  });
});
