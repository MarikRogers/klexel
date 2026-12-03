import { describe, it, expect } from 'vitest';
import { blendSeam, maxBlendWidth, patternThreshold, type BlendPattern, type BlendSides } from './blend';

/** Kachel w×h, alle Pixel unterschiedlich; `tag` trennt A und B */
function tile(w: number, h: number, tag: number): Uint32Array {
  const t = new Uint32Array(w * h);
  for (let i = 0; i < t.length; i++) t[i] = (tag << 24) | (i + 1);
  return t;
}
const A = 0xaa, B = 0xbb;
const isB = (v: number) => v >>> 24 === B;
const opts = (p: Partial<{ width: number; pattern: BlendPattern; seed: number; sides: BlendSides }> = {}) =>
  ({ width: 2, pattern: 'bayer4' as BlendPattern, seed: 1, sides: 'both' as BlendSides, ...p });

/** Anteil der B-Pixel in Spalte x einer Kachel (axis right) */
function fractionB(t: Uint32Array, w: number, h: number, x: number): number {
  let n = 0;
  for (let y = 0; y < h; y++) if (isB(t[y * w + x])) n++;
  return n / h;
}

function transpose(t: Uint32Array, w: number, h: number): Uint32Array {
  const o = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + y] = t[y * w + x];
  return o;
}

describe('blendSeam', () => {
  const patterns: BlendPattern[] = ['bayer2', 'bayer4', 'noise', 'steps'];

  it('jedes Pixel ist A oder B an derselben Koordinate; außerhalb des Bands unverändert', () => {
    const w = 8, h = 8, a = tile(w, h, A), b = tile(w, h, B);
    for (const pattern of patterns) for (const sides of ['both', 'a', 'b'] as BlendSides[]) {
      const r = blendSeam(a, b, w, h, 'right', opts({ width: 3, pattern, sides }));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        expect([a[i], b[i]]).toContain(r.a[i]);
        expect([a[i], b[i]]).toContain(r.b[i]);
        if (x < w - 3) expect(r.a[i]).toBe(a[i]); // links vom Band in A
        if (x >= 3) expect(r.b[i]).toBe(b[i]);    // rechts vom Band in B
      }
    }
  });

  it('Eingaben bleiben unverändert, Ausgaben sind Kopien', () => {
    const a = tile(4, 4, A), b = tile(4, 4, B), a0 = a.slice(), b0 = b.slice();
    const r = blendSeam(a, b, 4, 4, 'right', opts({ width: 2, pattern: 'noise' }));
    expect(a).toEqual(a0); expect(b).toEqual(b0);
    expect(r.a).not.toBe(a); expect(r.b).not.toBe(b);
  });

  it('Breite 1: nur die zwei Spalten an der Naht ändern sich', () => {
    const w = 6, h = 16, a = tile(w, h, A), b = tile(w, h, B);
    const r = blendSeam(a, b, w, h, 'right', opts({ width: 1, pattern: 'noise', seed: 7 }));
    for (let x = 0; x < w; x++) {
      if (x !== w - 1) expect(fractionB(r.a, w, h, x)).toBe(0);
      if (x !== 0) expect(fractionB(r.b, w, h, x)).toBe(1);
    }
    // Band 2: A-Spalte p = 0.25, B-Spalte p = 0.75 → gemischt
    expect(fractionB(r.a, w, h, w - 1)).toBeGreaterThan(0);
    expect(fractionB(r.b, w, h, 0)).toBeLessThan(1);
  });

  it('Bayer 4×4: Anteil je Spalte folgt der Wahrscheinlichkeit (±5/16, jede Spalte sieht nur 4 der 16 Schwellen) und steigt über das Band', () => {
    const w = 8, h = 16, k = 4, a = tile(w, h, A), b = tile(w, h, B);
    const r = blendSeam(a, b, w, h, 'right', opts({ width: k, pattern: 'bayer4' }));
    const cols = [...Array(k).keys()].map(t => fractionB(r.a, w, h, w - k + t))
      .concat([...Array(k).keys()].map(t => fractionB(r.b, w, h, t)));
    cols.forEach((f, t) => expect(Math.abs(f - (t + 0.5) / (2 * k))).toBeLessThanOrEqual(5 / 16));
    const half = (xs: number[]) => xs.reduce((s, v) => s + v, 0);
    expect(half(cols.slice(0, k))).toBeLessThan(half(cols.slice(k)));
    expect(cols[0]).toBeLessThan(cols[2 * k - 1]);
  });

  it('Bayer bei beiden Seiten: an der Naht gespiegelt, beide Seiten mischen gleich stark (auch 2×2 bei Breite 2)', () => {
    for (const [pattern, k] of [['bayer2', 1], ['bayer2', 2], ['bayer2', 3], ['bayer4', 2], ['bayer4', 4], ['bayer4', 5]] as Array<[BlendPattern, number]>) {
      const w = 12, h = 16, a = tile(w, h, A), b = tile(w, h, B);
      const r = blendSeam(a, b, w, h, 'right', opts({ width: k, pattern }));
      for (let d = 0; d < k; d++) {
        const bInA = fractionB(r.a, w, h, w - 1 - d), aInB = 1 - fractionB(r.b, w, h, d);
        expect(bInA).toBe(aInB);
        // Die Spalte direkt an der Naht mischt immer (vorher bei 2×2 / Breite 2 nur auf der B-Seite)
        if (d === 0) { expect(bInA).toBeGreaterThan(0); expect(bInA).toBeLessThan(1); }
      }
    }
  });

  it('Rauschen: Anteil je Spalte im Mittel nahe der Wahrscheinlichkeit', () => {
    const w = 32, h = 128, k = 16, a = tile(w, h, A), b = tile(w, h, B);
    const r = blendSeam(a, b, w, h, 'right', opts({ width: k, pattern: 'noise', seed: 42 }));
    for (let t = 0; t < 2 * k; t++) {
      const f = t < k ? fractionB(r.a, w, h, w - k + t) : fractionB(r.b, w, h, t - k);
      expect(Math.abs(f - (t + 0.5) / (2 * k))).toBeLessThan(0.15);
    }
  });

  it('größte Breite bei „beide“: ganze Kachel betroffen, äußerste Spalten fast unverändert', () => {
    const w = 16, h = 64, a = tile(w, h, A), b = tile(w, h, B);
    const k = maxBlendWidth(w, h, 'right', 'both');
    expect(k).toBe(8);
    const r = blendSeam(a, b, w, h, 'right', opts({ width: k, pattern: 'bayer4' }));
    expect(fractionB(r.a, w, h, 8)).toBeLessThanOrEqual(0.25);
    expect(fractionB(r.b, w, h, 7)).toBeGreaterThanOrEqual(0.75);
    // links von Spalte 8 in A unverändert
    for (let x = 0; x < 8; x++) expect(fractionB(r.a, w, h, x)).toBe(0);
  });

  it('Breite wird auf 1..Maximum begrenzt', () => {
    expect(maxBlendWidth(16, 8, 'right', 'both')).toBe(8);
    expect(maxBlendWidth(16, 8, 'down', 'both')).toBe(4);
    expect(maxBlendWidth(16, 8, 'right', 'b')).toBe(16);
    expect(maxBlendWidth(1, 1, 'right', 'both')).toBe(1);
    const a = tile(4, 4, A), b = tile(4, 4, B);
    expect(blendSeam(a, b, 4, 4, 'right', opts({ width: 99 }))).toEqual(blendSeam(a, b, 4, 4, 'right', opts({ width: 2 })));
    expect(blendSeam(a, b, 4, 4, 'right', opts({ width: 0 }))).toEqual(blendSeam(a, b, 4, 4, 'right', opts({ width: 1 })));
  });

  it('nur A bzw. nur B: die andere Kachel bleibt bitgleich, Band liegt ganz in einer Kachel', () => {
    const w = 8, h = 16, a = tile(w, h, A), b = tile(w, h, B);
    const ra = blendSeam(a, b, w, h, 'right', opts({ width: 4, sides: 'a' }));
    expect(ra.b).toEqual(b);
    expect(fractionB(ra.a, w, h, w - 1)).toBeGreaterThan(fractionB(ra.a, w, h, w - 4));
    for (let x = 0; x < w - 4; x++) expect(fractionB(ra.a, w, h, x)).toBe(0);
    const rb = blendSeam(a, b, w, h, 'right', opts({ width: 8, sides: 'b' })); // ganze Kachel
    expect(rb.a).toEqual(a);
    expect(fractionB(rb.b, w, h, 0)).toBeLessThan(fractionB(rb.b, w, h, 7));
    expect(fractionB(rb.b, w, h, 0)).toBeLessThanOrEqual(0.25); // an der Naht fast ganz A
  });

  it('gleicher Seed → gleiches Ergebnis; anderer Seed ändert Rauschen und Stufen, nicht Bayer', () => {
    const w = 16, h = 16, a = tile(w, h, A), b = tile(w, h, B);
    for (const pattern of patterns) {
      const r1 = blendSeam(a, b, w, h, 'right', opts({ width: 6, pattern, seed: 1 }));
      const r1b = blendSeam(a, b, w, h, 'right', opts({ width: 6, pattern, seed: 1 }));
      const r2 = blendSeam(a, b, w, h, 'right', opts({ width: 6, pattern, seed: 2 }));
      expect(r1).toEqual(r1b);
      if (pattern === 'noise' || pattern === 'steps') expect(r1).not.toEqual(r2);
      else expect(r1).toEqual(r2);
    }
  });

  it('Stufen: je Zeile genau ein Wechsel von A nach B über das Band', () => {
    const w = 8, h = 32, k = 4, a = tile(w, h, A), b = tile(w, h, B);
    for (const seed of [1, 2, 3]) {
      const r = blendSeam(a, b, w, h, 'right', opts({ width: k, pattern: 'steps', seed }));
      for (let y = 0; y < h; y++) {
        const band = [...Array(k).keys()].map(t => isB(r.a[y * w + w - k + t]))
          .concat([...Array(k).keys()].map(t => isB(r.b[y * w + t])));
        const switches = band.filter((v, i) => i > 0 && v !== band[i - 1]).length;
        expect(switches).toBeLessThanOrEqual(1);
        expect(band.indexOf(true) === -1 || band.slice(band.indexOf(true)).every(v => v)).toBe(true);
      }
    }
  });

  it('down entspricht right auf transponierten Kacheln (auch nicht quadratisch)', () => {
    const w = 8, h = 12, a = tile(w, h, A), b = tile(w, h, B);
    for (const pattern of patterns) for (const sides of ['both', 'a', 'b'] as BlendSides[]) {
      const o = opts({ width: 3, pattern, seed: 5, sides });
      const down = blendSeam(a, b, w, h, 'down', o);
      const right = blendSeam(transpose(a, w, h), transpose(b, w, h), h, w, 'right', o);
      expect(down.a).toEqual(transpose(right.a, h, w));
      expect(down.b).toEqual(transpose(right.b, h, w));
    }
  });

  it('nicht quadratisch, axis right: 8×12 mit Band 3', () => {
    const w = 8, h = 12, a = tile(w, h, A), b = tile(w, h, B);
    const r = blendSeam(a, b, w, h, 'right', opts({ width: 3, pattern: 'bayer2' }));
    expect(r.a.length).toBe(96);
    expect(fractionB(r.a, w, h, 7)).toBeGreaterThan(0);
    expect(fractionB(r.a, w, h, 4)).toBe(0);
  });

  it('wirft bei falscher Länge', () => {
    expect(() => blendSeam(new Uint32Array(3), new Uint32Array(4), 2, 2, 'right', opts())).toThrow();
  });
});

describe('patternThreshold', () => {
  it('liegt in [0, 1) und ist deterministisch', () => {
    for (const p of ['bayer2', 'bayer4', 'noise', 'steps'] as BlendPattern[]) {
      for (let i = 0; i < 50; i++) {
        const v = patternThreshold(p, 9, i, i * 3 % 7);
        expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1);
        expect(patternThreshold(p, 9, i, i * 3 % 7)).toBe(v);
      }
    }
  });
  it('Bayer 2×2 nimmt jede der vier Stufen genau einmal', () => {
    const vs = [0, 1].flatMap(y => [0, 1].map(x => patternThreshold('bayer2', 0, y, x))).sort();
    expect(new Set(vs).size).toBe(4);
  });
  it('Stufen hängen nur von der Position längs der Naht ab', () => {
    expect(patternThreshold('steps', 3, 5, 0)).toBe(patternThreshold('steps', 3, 5, 6));
  });
});
