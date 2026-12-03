/**
 * Übergang an einer Naht zwischen zwei Kacheln (Tileset-Modus, Phase 5).
 * Im Band an der Naht übernimmt jedes Pixel entweder A oder B an derselben Kachelkoordinate. Neue Farben entstehen
 * nicht; die Wahrscheinlichkeit für B steigt über das Band an.
 */

export type BlendPattern = 'bayer2' | 'bayer4' | 'noise' | 'steps';
export type BlendSides = 'both' | 'a' | 'b';
/** right: A links, B rechts (senkrechte Naht); down: A oben, B unten */
export type BlendAxis = 'right' | 'down';

export interface BlendOptions {
  /** Breite je Seite in Pixeln; wird auf 1..maxBlendWidth begrenzt */
  width: number;
  pattern: BlendPattern;
  seed: number;
  sides: BlendSides;
}

const BAYER2 = [0, 2, 3, 1];
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Ganzzahl-Hash → [0, 1) */
function hash01(...ns: number[]): number {
  let h = 0x9e3779b9;
  for (const n of ns) {
    h = Math.imul(h ^ (n | 0), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}

/**
 * Schwelle des Musters in [0, 1); ein Pixel nimmt B, wenn seine Wahrscheinlichkeit größer ist.
 * `along` = Position längs der Naht, `dist` = Abstand von der Naht innerhalb einer Kachel (0 = direkt an der Naht),
 * `side` = 0 für A, 1 für B (nur Rauschen nutzt es).
 * Bayer über den Abstand zur Naht: Jede Spalte einer Bayer-Matrix ist unter T → 1 − T symmetrisch, daher mischen
 * beide Seiten gleich stark (über die Position im Band gezählt mischte 2×2 bei Breite 2 nur auf der B-Seite).
 */
export function patternThreshold(pattern: BlendPattern, seed: number, along: number, dist: number, side: 0 | 1 = 1): number {
  switch (pattern) {
    case 'bayer2': return (BAYER2[(along & 1) * 2 + (dist & 1)] + 0.5) / 4;
    case 'bayer4': return (BAYER4[(along & 3) * 4 + (dist & 3)] + 0.5) / 16;
    case 'noise': return hash01(seed, along, dist, side);
    case 'steps': return hash01(seed, along, 0x5eed);
  }
}

/** Größte Breite je Seite: halbe Kachel quer zur Naht bei „beide“, sonst die ganze Kachel (mindestens 1). */
export function maxBlendWidth(w: number, h: number, axis: BlendAxis, sides: BlendSides): number {
  const across = axis === 'right' ? w : h;
  return Math.max(1, sides === 'both' ? Math.floor(across / 2) : across);
}

/** Erzeugt den Übergang; a und b (je w×h) bleiben unverändert, die Ergebnisse sind Kopien. */
export function blendSeam(a: Uint32Array, b: Uint32Array, w: number, h: number, axis: BlendAxis, o: BlendOptions): { a: Uint32Array; b: Uint32Array } {
  if (a.length !== w * h || b.length !== w * h) throw new RangeError('Kachel passt nicht zur Größe');
  const outA = a.slice(), outB = b.slice();
  const across = axis === 'right' ? w : h, alongLen = axis === 'right' ? h : w;
  const k = Math.min(Math.max(1, Math.floor(o.width)), maxBlendWidth(w, h, axis, o.sides));
  const inA = o.sides !== 'b', inB = o.sides !== 'a';
  const band = (inA ? k : 0) + (inB ? k : 0);
  // Index in einer Kachel aus Position längs der Naht und Position quer (0 = A-ferner Rand der Kachel)
  const idx = (along: number, c: number) => (axis === 'right' ? along * w + c : c * w + along);

  for (let along = 0; along < alongLen; along++) {
    for (let t = 0; t < band; t++) {
      const p = (t + 0.5) / band;
      if (inA && t < k) {
        // Band in A: die letzten k Spalten/Zeilen vor der Naht; Abstand zur Naht k − 1 − t
        const i = idx(along, across - k + t);
        outA[i] = p > patternThreshold(o.pattern, o.seed, along, k - 1 - t, 0) ? b[i] : a[i];
      } else {
        const d = t - (inA ? k : 0);
        const i = idx(along, d);
        outB[i] = p > patternThreshold(o.pattern, o.seed, along, d, 1) ? b[i] : a[i];
      }
    }
  }
  return { a: outA, b: outB };
}
