import { describe, it, expect } from 'vitest';
import { PixelDocument } from '../model/Document';
import { History } from '../model/History';
import { Selection } from '../model/Selection';
import { SelectionSession } from './SelectionSession';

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

/** Zwischenablage mit 2×1 Pixeln: RED, BLUE (aus (0,0)-(1,0)) */
function withClip() {
  const s = setup();
  fill(s.doc, 0, 0, RED); fill(s.doc, 1, 0, BLUE);
  s.session.select(rect(0, 0, 1, 0), 'replace');
  s.session.copy();
  return s;
}

describe('Stempeln', () => {
  it('ein Stempel ist ein Undo-Schritt, die Quelle bleibt', () => {
    const { doc, history, session } = withClip();
    expect(session.stampBegin()).toBe('ok');
    session.stampAt(3, 4);
    expect(session.stampEnd()).toBe(true);
    expect([doc.get(3, 4), doc.get(4, 4)]).toEqual([RED, BLUE]);
    expect([doc.get(0, 0), doc.get(1, 0)]).toEqual([RED, BLUE]);
    expect(history.undo()).toBe(true);
    expect([doc.get(3, 4), doc.get(4, 4)]).toEqual([0, 0]);
    expect(history.canUndo).toBe(false);
  });

  it('drei Stempel in einer Transaktion sind ein Schritt', () => {
    const { doc, history, session } = withClip();
    session.stampBegin();
    session.stampAt(0, 2); session.stampAt(2, 2); session.stampAt(4, 2);
    session.stampEnd();
    expect([0, 1, 2, 3, 4, 5].map(x => doc.get(x, 2))).toEqual([RED, BLUE, RED, BLUE, RED, BLUE]);
    history.undo();
    expect([0, 1, 2, 3, 4, 5].map(x => doc.get(x, 2))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(history.canUndo).toBe(false);
  });

  it('die Maske der Zwischenablage gilt', () => {
    const { doc, session } = setup();
    fill(doc, 0, 0, RED); fill(doc, 1, 0, BLUE); fill(doc, 2, 0, RED);
    session.select(rect(0, 0, 2, 0), 'replace');
    session.select(rect(1, 0, 1, 0), 'subtract');
    session.copy();
    fill(doc, 4, 3, BLUE); // darf nicht überschrieben werden (Maske 0 an dieser Stelle)
    session.stampBegin(); session.stampAt(3, 3); session.stampEnd();
    expect([doc.get(3, 3), doc.get(4, 3), doc.get(5, 3)]).toEqual([RED, BLUE, RED]);
  });

  it('transparente Pixel der Zwischenablage überschreiben nichts', () => {
    const { doc, session } = setup();
    fill(doc, 0, 0, RED); // (1,0) bleibt transparent, liegt aber in der Auswahl
    session.select(rect(0, 0, 1, 0), 'replace');
    session.copy();
    fill(doc, 5, 5, BLUE);
    session.stampBegin(); session.stampAt(4, 5); session.stampEnd();
    expect([doc.get(4, 5), doc.get(5, 5)]).toEqual([RED, BLUE]);
  });

  it('über den Bildrand wird abgeschnitten', () => {
    const { doc, session } = withClip();
    session.stampBegin();
    session.stampAt(7, 7);   // BLUE fällt rechts heraus
    session.stampAt(-1, 6);  // RED fällt links heraus
    session.stampAt(20, 20); // ganz außerhalb
    session.stampEnd();
    expect(doc.get(7, 7)).toBe(RED);
    expect(doc.get(0, 6)).toBe(BLUE);
  });

  it('stampCancel hinterlässt keine Änderung und keinen Schritt', () => {
    const { doc, history, session } = withClip();
    session.stampBegin();
    session.stampAt(3, 3); session.stampAt(5, 5);
    session.stampCancel();
    expect([doc.get(3, 3), doc.get(5, 5)]).toEqual([0, 0]);
    expect(history.canUndo).toBe(false);
    expect(session.stampEnd()).toBe(false); // keine offene Transaktion mehr
  });

  it('eine schwebende Auswahl wird vorher abgesetzt (eigener Schritt)', () => {
    const { doc, history, session } = withClip();
    session.moveBy(0, 1); // schwebt bei (0,1)
    session.stampBegin(); session.stampAt(4, 6); session.stampEnd();
    expect(session.isFloating).toBe(false);
    expect([doc.get(0, 1), doc.get(4, 6)]).toEqual([RED, RED]);
    history.undo(); // Stempel
    expect(doc.get(4, 6)).toBe(0);
    expect(doc.get(0, 1)).toBe(RED);
    history.undo(); // Absetzen
    expect([doc.get(0, 0), doc.get(0, 1)]).toEqual([RED, 0]);
  });

  it('stampAt ohne stampBegin tut nichts', () => {
    const { doc, history, session } = withClip();
    session.stampAt(3, 3);
    expect(doc.get(3, 3)).toBe(0);
    expect(history.canUndo).toBe(false);
  });
});

describe('Stempeln: Sperren und leere Zwischenablage', () => {
  it('ohne Zwischenablage: none', () => {
    const { session } = setup();
    expect(session.stampBegin()).toBe('none');
  });

  it('gesperrte oder ausgeblendete Ebene: Fehler ohne Änderung', () => {
    for (const [props, expected] of BLOCKS) {
      const { doc, history, session } = withClip();
      doc.setLayerProps(doc.activeId, props);
      expect(session.stampBegin()).toBe(expected);
      session.stampAt(3, 3);
      expect(session.stampEnd()).toBe(false);
      expect(doc.get(3, 3)).toBe(0);
      expect(history.canUndo).toBe(false);
    }
  });
});
