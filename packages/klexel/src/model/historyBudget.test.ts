import { describe, it, expect } from 'vitest';
import { PixelDocument } from './Document';
import { History, HISTORY_MAX_BYTES } from './History';

const px = (doc: PixelDocument, x: number, y: number) => doc.data[y * doc.width + x];

/** Ein Strich, der n Pixel der ersten Zeilen mit Farbe c füllt */
function strokeN(h: History, doc: PixelDocument, n: number, c: number) {
  h.begin();
  for (let i = 0; i < n; i++) h.set(i % doc.width, Math.floor(i / doc.width), c);
  h.commit();
}

describe('History: kompakte Pixel-Schritte', () => {
  it('Undo/Redo eines großen Strichs stellt jeden Pixel wieder her', () => {
    const doc = new PixelDocument(64, 64);
    const h = new History(doc);
    strokeN(h, doc, 64 * 64, 0x112233ff);
    strokeN(h, doc, 100, 0xff0000ff); // überschreibt einen Teil
    h.undo();
    expect(px(doc, 0, 0)).toBe(0x112233ff);
    h.undo();
    expect([...doc.data].every((v) => v === 0)).toBe(true);
    h.redo(); h.redo();
    expect(px(doc, 99 % 64, 1)).toBe(0xff0000ff);
    expect(px(doc, 63, 63)).toBe(0x112233ff);
  });

  it('ein Pixel-Schritt zählt 12 Byte je Pixel (plus Pauschale)', () => {
    const doc = new PixelDocument(32, 32);
    const h = new History(doc);
    strokeN(h, doc, 1000, 0x112233ff);
    expect(h.byteSize).toBeGreaterThanOrEqual(12_000);
    expect(h.byteSize).toBeLessThan(12_000 + 1024);
  });
});

describe('History: Byte-Grenze', () => {
  it('Standardgrenze ist 64 MiB', () => {
    expect(HISTORY_MAX_BYTES).toBe(64 * 1024 * 1024);
  });

  it('älteste Schritte fallen heraus, sobald die Byte-Grenze überschritten ist', () => {
    const doc = new PixelDocument(32, 32);
    // 1000 Pixel ≈ 12 KB je Schritt; Platz für etwa 2
    const h = new History(doc, 100, 25_000);
    strokeN(h, doc, 1000, 1);
    strokeN(h, doc, 1000, 2);
    strokeN(h, doc, 1000, 3);
    expect(h.byteSize).toBeLessThanOrEqual(25_000);
    expect(h.undo()).toBe(true);
    expect(h.undo()).toBe(true);
    expect(h.undo()).toBe(false); // der erste Strich ist nicht mehr rückgängig zu machen
    expect(px(doc, 0, 0)).toBe(1);
  });

  it('der neueste Schritt bleibt, auch wenn er allein größer als die Grenze ist', () => {
    const doc = new PixelDocument(32, 32);
    const h = new History(doc, 100, 100);
    strokeN(h, doc, 10, 1);
    strokeN(h, doc, 1000, 2);
    expect(h.undo()).toBe(true);
    expect(h.canUndo).toBe(false);
    expect(px(doc, 0, 0)).toBe(1);
  });

  it('Undo/Redo verschiebt nur, die Summe bleibt gleich; neuer Schritt verwirft die Redo-Liste', () => {
    const doc = new PixelDocument(32, 32);
    const h = new History(doc);
    strokeN(h, doc, 500, 1);
    strokeN(h, doc, 300, 2);
    const total = h.byteSize;
    h.undo();
    expect(h.byteSize).toBe(total);
    h.redo(); h.undo();
    expect(h.byteSize).toBe(total);
    strokeN(h, doc, 10, 3); // Redo (300 Pixel) verfällt
    expect(h.byteSize).toBeLessThan(total);
  });

  it('dropLast holt mehrere herausgefallene Schritte zurück und stellt die Summe wieder her', () => {
    const doc = new PixelDocument(32, 32);
    const h = new History(doc, 100, 25_000);
    strokeN(h, doc, 1000, 1);
    strokeN(h, doc, 1000, 2);
    const before = h.byteSize;
    h.begin();
    for (let i = 0; i < 32 * 32; i++) h.set(i % 32, Math.floor(i / 32), 3); // ~12 KB, verdrängt beide
    h.commit();
    expect(h.dropLast()).toBe(true);
    expect(h.byteSize).toBe(before);
    expect(px(doc, 0, 0)).toBe(2);
    expect(h.undo()).toBe(true);
    expect(h.undo()).toBe(true);
    expect(px(doc, 0, 0)).toBe(0);
  });

  it('Ebenen-Schritte: Größe bleibt stimmig, auch wenn die Ebene danach weiter bemalt wird', () => {
    const doc = new PixelDocument(16, 16);
    const h = new History(doc);
    h.addLayer();
    strokeN(h, doc, 16 * 16, 5); // legt in der neuen Ebene ein Cel an
    h.undo(); h.undo();
    h.redo(); h.redo();
    const total = h.byteSize;
    h.undo(); h.undo();
    expect(h.byteSize).toBe(total);
    strokeN(h, doc, 1, 9); // verwirft beide Redo-Schritte
    expect(h.byteSize).toBeGreaterThan(0);
    expect(h.byteSize).toBeLessThan(1024);
  });

  it('Leinwand ändern zählt die Cels vor und nach der Änderung', () => {
    const doc = new PixelDocument(16, 16);
    const h = new History(doc);
    strokeN(h, doc, 1, 1);
    const afterStroke = h.byteSize;
    h.resize(32, 32);
    expect(h.byteSize - afterStroke).toBeGreaterThanOrEqual(16 * 16 * 4 + 32 * 32 * 4);
  });
});
