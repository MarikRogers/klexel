import { describe, it, expect } from 'vitest';
import { PixelDocument, MAX_PIXELS, MAX_SIZE } from './Document';
import { History } from './History';

const R = 0xff0000ff, G = 0x00ff00ff, B = 0x0000ffff;

function setup(w = 4, h = 4) {
  const doc = new PixelDocument(w, h);
  return { doc, h: new History(doc) };
}
function stroke(h: History, x: number, y: number, c: number) {
  h.begin(); h.set(x, y, c); h.commit();
}
const cel = (d: PixelDocument, layerId = d.activeId, frameId = d.currentFrameId) => d.cel(layerId, frameId);

describe('History.resize', () => {
  it('verkleinert mit Anker oben links; Undo/Redo stellen Größe und Pixel her', () => {
    const { doc, h } = setup(4, 4);
    stroke(h, 0, 0, R); stroke(h, 3, 3, G); stroke(h, 1, 2, B);
    expect(h.resize(2, 3)).toBe(true);
    expect([doc.width, doc.height]).toEqual([2, 3]);
    expect(doc.getComposite(0, 0)).toBe(R);
    expect(doc.getComposite(1, 2)).toBe(B);
    expect(cel(doc)!.length).toBe(6);
    expect(h.undo()).toBe(true);
    expect([doc.width, doc.height]).toEqual([4, 4]);
    expect(doc.getComposite(3, 3)).toBe(G); // abgeschnittenes Pixel ist wieder da
    expect(doc.getComposite(1, 2)).toBe(B);
    expect(h.redo()).toBe(true);
    expect([doc.width, doc.height]).toEqual([2, 3]);
    expect(doc.getComposite(1, 2)).toBe(B);
    expect(doc.inBounds(3, 3)).toBe(false);
  });

  it('vergrößert: Inhalt bleibt an seiner Stelle, neue Fläche transparent', () => {
    const { doc, h } = setup(2, 2);
    stroke(h, 1, 1, R);
    h.resize(5, 3);
    expect(doc.getComposite(1, 1)).toBe(R);
    expect(doc.getComposite(4, 2)).toBe(0);
    expect(Array.from(cel(doc)!).filter(v => v)).toEqual([R]);
  });

  it('Pixel-Schritte vor dem Ändern lassen sich danach korrekt zurücknehmen', () => {
    const { doc, h } = setup(4, 4);
    stroke(h, 3, 0, R); // liegt nach dem Verkleinern außerhalb
    stroke(h, 0, 1, G);
    h.resize(2, 2);
    h.undo(); // resize
    h.undo(); // G
    expect(doc.getComposite(0, 1)).toBe(0);
    expect(doc.getComposite(3, 0)).toBe(R);
    h.undo(); // R
    expect(doc.getComposite(3, 0)).toBe(0);
    h.redo(); h.redo(); h.redo();
    expect([doc.width, doc.height]).toEqual([2, 2]);
    expect(doc.getComposite(0, 1)).toBe(G);
  });

  it('Pixel-Schritte nach dem Ändern: Undo/Redo in der neuen Größe', () => {
    const { doc, h } = setup(2, 2);
    h.resize(6, 6);
    stroke(h, 5, 5, B);
    expect(doc.getComposite(5, 5)).toBe(B);
    h.undo();
    expect(doc.getComposite(5, 5)).toBe(0);
    h.undo(); // resize
    expect(doc.width).toBe(2);
    h.redo(); h.redo();
    expect(doc.getComposite(5, 5)).toBe(B);
  });

  it('alle Ebenen und Frames; fehlende Cels bleiben fehlend', () => {
    const { doc, h } = setup(4, 4);
    const upper = h.addLayer()!;
    const f2 = h.addFrame()!; // aktueller Frame ist jetzt f2
    doc.ensureCel(1, 1)[0] = R;          // Ebene 1, Frame 1
    doc.ensureCel(upper.id, f2.id)[5] = G; // obere Ebene, Frame 2: Pixel (1,1)
    // Ebene 1/Frame 2 und obere Ebene/Frame 1 haben kein Cel
    expect(doc.cel(1, f2.id)).toBeUndefined();
    h.resize(3, 2);
    expect(doc.cel(1, 1)![0]).toBe(R);
    expect(doc.cel(upper.id, f2.id)![3 + 1]).toBe(G);
    expect(doc.cel(1, f2.id)).toBeUndefined();
    expect(doc.cel(upper.id, 1)).toBeUndefined();
    for (const l of doc.layers) for (const c of l.cels.values()) expect(c.length).toBe(6);
    h.undo();
    expect(doc.cel(upper.id, f2.id)![5]).toBe(G);
    expect(doc.cel(1, f2.id)).toBeUndefined();
    for (const l of doc.layers) for (const c of l.cels.values()) expect(c.length).toBe(16);
  });

  it('Composite-Cache wird verworfen (auch für nicht aktuelle Frames)', () => {
    const { doc, h } = setup(4, 4);
    const f2 = h.addFrame()!;
    doc.ensureCel(1, 1)[0] = R;
    doc.setCurrentFrame(1);
    expect(doc.compositeFrame(1).length).toBe(16);
    expect(doc.compositeFrame(f2.id).length).toBe(16);
    h.resize(2, 2);
    expect(doc.compositeFrame(1).length).toBe(4);
    expect(doc.compositeFrame(f2.id).length).toBe(4);
    expect(doc.compositeFrame(1)[0]).toBe(R);
    h.undo();
    expect(doc.compositeFrame(f2.id).length).toBe(16);
  });

  it('gleiche Größe: false, kein Schritt', () => {
    const { h } = setup(4, 4);
    expect(h.resize(4, 4)).toBe(false);
    expect(h.canUndo).toBe(false);
  });

  it('ungültige Größe oder offener Strich: false, Dokument unverändert', () => {
    const { doc, h } = setup(4, 4);
    expect(h.resize(0, 4)).toBe(false);
    expect(h.resize(MAX_SIZE + 1, 4)).toBe(false);
    expect(h.resize(2.5, 4)).toBe(false);
    h.begin(); h.set(0, 0, R);
    expect(h.resize(2, 2)).toBe(false);
    h.commit();
    expect([doc.width, doc.height]).toEqual([4, 4]);
    expect(h.canUndo).toBe(true); // nur der Strich
  });

  it('Speicherbudget überschritten: false, Dokument unverändert', () => {
    const { doc, h } = setup(16, 16);
    // 16 Ebenen × 64 Frames × 128 × 128 übersteigt das Budget; so viele Ebenen/Frames passen bei 16×16
    for (let i = 0; i < 15; i++) h.addLayer();
    for (let i = 0; i < 63; i++) h.addFrame();
    expect(128 * 128 * 16 * 64).toBeGreaterThan(MAX_PIXELS);
    expect(h.resize(128, 128)).toBe(false);
    expect([doc.width, doc.height]).toEqual([16, 16]);
  });

  it('dropLast nach resize stellt den Zustand davor her, ohne Redo', () => {
    const { doc, h } = setup(4, 4);
    stroke(h, 3, 3, R);
    h.resize(2, 2);
    expect(h.dropLast()).toBe(true);
    expect([doc.width, doc.height]).toEqual([4, 4]);
    expect(doc.getComposite(3, 3)).toBe(R);
    expect(h.canRedo).toBe(false);
  });

  it('Kachel-Raster bleibt beim Ändern und bei Undo unverändert', () => {
    const { doc, h } = setup(4, 4);
    doc.tileGrid = { ...doc.tileGrid, on: true, w: 2, h: 2 };
    h.resize(8, 8);
    h.undo();
    expect(doc.tileGrid).toMatchObject({ on: true, w: 2, h: 2 });
  });

  it('nach Redo malen verändert die Pixel des Schritts nicht (keine geteilten Arrays)', () => {
    const { doc, h } = setup(4, 4);
    stroke(h, 0, 0, R); // Cel existiert, steckt also im Schritt
    h.resize(2, 2);
    h.undo(); h.redo();
    doc.cel(1, 1)![0] = G; doc.touch(); // direkt, ohne History
    h.undo();
    expect(doc.getComposite(0, 0)).toBe(R);
    doc.cel(1, 1)![0] = B; doc.touch();
    h.redo();
    expect(doc.getComposite(0, 0)).toBe(R);
  });
});
