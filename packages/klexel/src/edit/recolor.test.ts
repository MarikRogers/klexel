import { describe, it, expect } from 'vitest';
import { PixelDocument } from '../model/Document';
import { History } from '../model/History';
import { Selection } from '../model/Selection';
import { selectionColors, recolorSelection } from './recolor';

const RED = 0xff0000ff, BLUE = 0x0000ffff, GREEN = 0x00ff00ff;

function setup() {
  const doc = new PixelDocument(4, 4);
  const history = new History(doc);
  const put = (x: number, y: number, c: number) => { doc.ensureCel(doc.activeId, doc.currentFrameId)[y * 4 + x] = c; };
  const cel = () => doc.cel(doc.activeId, doc.currentFrameId);
  return { doc, history, put, cel };
}

describe('selectionColors', () => {
  it('liefert nur Farben innerhalb der Auswahl, häufigste zuerst, ohne Transparenz', () => {
    const { put, cel } = setup();
    put(0, 0, RED); put(1, 0, BLUE); put(2, 0, BLUE); put(3, 3, GREEN);
    const sel = Selection.rect(4, 4, 0, 0, 2, 2);
    expect(selectionColors(cel(), sel.mask)).toEqual([BLUE, RED]);
  });

  it('leeres Cel und leere Auswahl', () => {
    const { put, cel } = setup();
    expect(selectionColors(undefined, Selection.all(4, 4).mask)).toEqual([]);
    put(0, 0, RED);
    expect(selectionColors(cel(), Selection.empty(4, 4).mask)).toEqual([]);
  });

  it('ignoriert Pixel mit Alpha 0', () => {
    const { put, cel } = setup();
    put(0, 0, 0xff000000);
    expect(selectionColors(cel(), Selection.all(4, 4).mask)).toEqual([]);
  });
});

describe('recolorSelection', () => {
  it('ersetzt nicht zusammenhängende Pixel einer Farbe nur in der Auswahl, als ein Undo-Schritt', () => {
    const { doc, history, put, cel } = setup();
    put(0, 0, RED); put(2, 2, RED); put(1, 1, BLUE); put(3, 3, RED);
    const sel = Selection.rect(4, 4, 0, 0, 2, 2);
    expect(recolorSelection(history, cel(), sel.mask, 4, RED, GREEN)).toBe(2);
    expect([doc.get(0, 0), doc.get(2, 2), doc.get(1, 1), doc.get(3, 3)]).toEqual([GREEN, GREEN, BLUE, RED]);
    expect(history.undo()).toBe(true);
    expect([doc.get(0, 0), doc.get(2, 2)]).toEqual([RED, RED]);
    expect(history.canUndo).toBe(false);
  });

  it('gleiche Farbe oder kein Treffer: kein Undo-Schritt', () => {
    const { history, put, cel } = setup();
    put(0, 0, RED);
    const all = Selection.all(4, 4).mask;
    expect(recolorSelection(history, cel(), all, 4, RED, RED)).toBe(0);
    expect(recolorSelection(history, cel(), all, 4, BLUE, GREEN)).toBe(0);
    expect(history.canUndo).toBe(false);
  });

  it('wirkt nur auf die aktive Ebene', () => {
    const { doc, history, put, cel } = setup();
    put(0, 0, RED);
    const base = doc.activeId;
    history.addLayer();
    doc.ensureCel(doc.activeId, doc.currentFrameId)[0] = RED;
    expect(recolorSelection(history, cel(), Selection.all(4, 4).mask, 4, RED, BLUE)).toBe(1);
    expect(doc.cel(base, doc.currentFrameId)![0]).toBe(RED);
    expect(doc.get(0, 0)).toBe(BLUE);
  });
});
