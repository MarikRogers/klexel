import type { Color } from '../model/Document';

/** Minimal benötigte Schreib-Schnittstelle (History): ein Undo-Schritt von begin() bis commit() */
export interface RecolorTarget {
  begin(): void;
  set(x: number, y: number, c: Color): boolean;
  commit(): boolean;
}

/**
 * Farben, die in der Auswahl vorkommen (deckende Pixel des Cels), die häufigste zuerst; bei Gleichstand die zuerst
 * gefundene. Transparente Pixel (Alpha 0) zählen nicht.
 */
export function selectionColors(cel: Uint32Array | undefined, mask: Uint8Array): Color[] {
  if (!cel) return [];
  const counts = new Map<Color, number>();
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const c = cel[i];
    if ((c & 0xff) === 0) continue;
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  // Map behält die Einfügereihenfolge; sort ist stabil
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/**
 * Ersetzt in der Auswahl jedes Pixel der Farbe `from` durch `to`, als ein Undo-Schritt.
 * Liefert die Anzahl geänderter Pixel (0: kein Undo-Schritt).
 */
export function recolorSelection(
  target: RecolorTarget, cel: Uint32Array | undefined, mask: Uint8Array, width: number, from: Color, to: Color,
): number {
  if (!cel || from === to) return 0;
  let n = 0;
  target.begin();
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || cel[i] !== from) continue;
    if (target.set(i % width, Math.floor(i / width), to)) n++;
  }
  target.commit();
  return n;
}
