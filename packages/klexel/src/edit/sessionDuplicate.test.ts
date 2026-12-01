import { describe, it, expect } from 'vitest';
import { PixelDocument } from '../model/Document';
import { History } from '../model/History';
import { Selection } from '../model/Selection';
import { SelectionSession, undoAction } from './SelectionSession';

function setup() {
  const doc = new PixelDocument(8, 8);
  const history = new History(doc);
  const session = new SelectionSession(() => doc, () => history);
  return { doc, history, session };
}

function fill(doc: PixelDocument, x: number, y: number, c: number): void {
  doc.ensureCel(doc.activeId, doc.currentFrameId)[y * doc.width + x] = c;
}

const RED = 0xff0000ff, BLUE = 0x0000ffff;
const rect = (x0: number, y0: number, x1: number, y1: number) => Selection.rect(8, 8, x0, y0, x1, y1);
const BLOCKS = [[{ locked: true }, 'locked'], [{ visible: false }, 'hidden']] as const;

describe('duplicate (nicht schwebend)', () => {
  it('hebt eine Kopie an, die Quelle bleibt unverändert', () => {
    const { doc, history, session } = setup();
    fill(doc, 1, 1, RED); fill(doc, 2, 1, BLUE);
    session.select(rect(1, 1, 2, 1), 'replace');
    expect(session.duplicate()).toBe('ok');
    expect(session.isFloating).toBe(true);
    expect(doc.get(1, 1)).toBe(RED);
    expect(doc.get(2, 1)).toBe(BLUE);
    expect(Array.from(session.floating!.pixels)).toEqual([RED, BLUE]);
    expect(history.canUndo).toBe(false);
  });

  it('Verschieben und Absetzen ergibt Original und Kopie als einen Undo-Schritt', () => {
    const { doc, history, session } = setup();
    fill(doc, 1, 1, RED);
    session.select(rect(1, 1, 1, 1), 'replace');
    session.duplicate();
    session.moveBy(3, 2);
    session.commit();
    expect(doc.get(1, 1)).toBe(RED);
    expect(doc.get(4, 3)).toBe(RED);
    expect(history.undo()).toBe(true);
    expect(doc.get(1, 1)).toBe(RED);
    expect(doc.get(4, 3)).toBe(0);
    expect(history.canUndo).toBe(false);
  });

  it('Lasso-Maske bleibt erhalten, nicht maskierte Pixel werden nicht kopiert', () => {
    const { doc, session } = setup();
    fill(doc, 1, 1, RED); fill(doc, 2, 1, BLUE);
    // Maske aus zwei getrennten Pixeln: (1,1) und (3,1); (2,1) liegt im Rechteck, ist aber nicht gewählt
    fill(doc, 3, 1, RED);
    session.select(rect(1, 1, 3, 1), 'replace');
    session.select(rect(2, 1, 2, 1), 'subtract');
    session.duplicate();
    expect(Array.from(session.floating!.mask)).toEqual([1, 0, 1]);
    session.moveBy(0, 3);
    session.commit();
    expect([doc.get(1, 4), doc.get(2, 4), doc.get(3, 4)]).toEqual([RED, 0, RED]);
    expect(doc.get(2, 1)).toBe(BLUE);
  });
});

describe('duplicate (schwebend)', () => {
  it('setzt das Original ab und lässt eine Kopie an derselben Stelle schweben', () => {
    const { doc, history, session } = setup();
    fill(doc, 1, 1, RED);
    session.select(rect(1, 1, 1, 1), 'replace');
    session.moveBy(2, 0);
    expect(session.duplicate()).toBe('ok');
    expect(session.isFloating).toBe(true);
    expect(session.floating).toMatchObject({ x: 3, y: 1, w: 1, h: 1 });
    expect(doc.get(3, 1)).toBe(RED); // Original abgesetzt
    expect(doc.get(1, 1)).toBe(0);   // Quelle des Verschiebens bleibt leer
    expect(history.canUndo).toBe(true);
  });

  it('zwei Kopien hintereinander, insgesamt zwei Undo-Schritte', () => {
    const { doc, history, session } = setup();
    fill(doc, 1, 1, RED);
    session.select(rect(1, 1, 1, 1), 'replace');
    session.moveBy(2, 0);          // schwebt bei (3,1)
    session.duplicate();           // Original bei (3,1) abgesetzt
    session.moveBy(2, 0);          // Kopie bei (5,1)
    session.commit();
    expect([doc.get(1, 1), doc.get(3, 1), doc.get(5, 1)]).toEqual([0, RED, RED]);
    expect(history.undo()).toBe(true);
    expect([doc.get(3, 1), doc.get(5, 1)]).toEqual([RED, 0]);
    expect(history.undo()).toBe(true);
    expect([doc.get(1, 1), doc.get(3, 1)]).toEqual([RED, 0]);
    expect(history.canUndo).toBe(false);
  });

  it('Undo während die Kopie schwebt, bricht nur die Kopie ab', () => {
    const { doc, history, session } = setup();
    fill(doc, 1, 1, RED);
    session.select(rect(1, 1, 1, 1), 'replace');
    session.moveBy(2, 0);
    session.duplicate();
    session.moveBy(0, 3);
    expect(undoAction(session)).toBe('cancel');
    session.cancel();
    expect(session.isFloating).toBe(false);
    expect(doc.get(3, 1)).toBe(RED);
    expect(doc.get(3, 4)).toBe(0);
    expect(history.canUndo).toBe(true);
  });
});

describe('duplicate: Sperren und leere Auswahl', () => {
  it('ohne Auswahl: none', () => {
    const { session } = setup();
    expect(session.duplicate()).toBe('none');
  });

  it('gesperrte oder ausgeblendete Ebene: Fehler ohne Änderung', () => {
    for (const [props, expected] of BLOCKS) {
      const { doc, history, session } = setup();
      fill(doc, 1, 1, RED);
      session.select(rect(1, 1, 1, 1), 'replace');
      doc.setLayerProps(doc.activeId, props);
      expect(session.duplicate()).toBe(expected);
      expect(session.isFloating).toBe(false);
      expect(doc.get(1, 1)).toBe(RED);
      expect(history.canUndo).toBe(false);
    }
  });
});
